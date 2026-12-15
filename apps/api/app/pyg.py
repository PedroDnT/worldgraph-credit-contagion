"""CPU-only PyTorch Geometric export. The workbench runs without either optional library."""

from collections import defaultdict
from io import BytesIO

from fastapi import HTTPException

NODE_FEATURES = ["baseLev", "baseLiq", "baseCov", "baseZ", "exposureWeight", "h", "z", "ever"]
EDGE_FEATURES = ["weight", "pruned", "firesale"]
AMOUNT_FEATURES = ["amount_brl_millions", "amount_known"]


def features(rows, fields, torch):
    return torch.tensor(
        [
            [*(row[k] for k in fields), row.get("amount") or 0, row.get("amount") is not None]
            for row in rows
        ],
        dtype=torch.float32,
    )


def export_pyg(snapshot: dict) -> bytes:
    try:
        import torch
        from torch_geometric.data import HeteroData
    except ImportError:
        raise HTTPException(
            503, "PyG export is optional. Install apps/api/requirements-pyg.txt and restart the API."
        ) from None

    graph = HeteroData()
    graph.schema_version = 1
    graph.snapshot_id = str(snapshot["id"])
    graph.as_of_date = str(snapshot["as_of_date"])
    graph.selic_rate = float(snapshot["selic_rate"])
    graph.source = snapshot["source"]
    graph.partial = bool(snapshot["silo_provenance"].get("partial"))
    graph.node_features = NODE_FEATURES + AMOUNT_FEATURES
    graph.edge_features = EDGE_FEATURES + AMOUNT_FEATURES

    by_type = defaultdict(list)
    indices = {}
    for node in snapshot["nodes_json"]:
        kind = node["type"]
        indices[node["id"]] = (kind, len(by_type[kind]))
        by_type[kind].append(node)
    for kind, nodes in by_type.items():
        store = graph[kind]
        store.x = features(nodes, NODE_FEATURES, torch)
        store.ids = [n["id"] for n in nodes]
        store.names = [n["name"] for n in nodes]
        store.origins = [n.get("origin", "catalog") for n in nodes]
        # Keep retrospective labels separate from the input features.
        store.realized = torch.tensor([n.get("realized", False) for n in nodes], dtype=torch.bool)

    by_relation = defaultdict(list)
    for edge in snapshot["edges_json"]:
        src = indices[edge["source"]][0]
        dst = indices[edge["target"]][0]
        by_relation[src, edge["type"], dst].append(edge)
    for key, edges in by_relation.items():
        store = graph[key]
        store.ids = [e["id"] for e in edges]
        store.origins = [e.get("origin", "catalog") for e in edges]
        store.edge_index = torch.tensor(
            [[indices[e[side]][1] for e in edges] for side in ("source", "target")],
            dtype=torch.long,
        )
        store.edge_attr = features(edges, EDGE_FEATURES, torch)
        store.active_mask = torch.tensor([not e["pruned"] for e in edges], dtype=torch.bool)
        # Match the effective propagation weight in the client engine.
        store.edge_weight = torch.tensor(
            [0 if e["pruned"] else e["weight"] * (2.5 if e["firesale"] else 1) for e in edges],
            dtype=torch.float32,
        )

    graph.validate(raise_on_error=True)
    output = BytesIO()
    torch.save(graph, output)
    return output.getvalue()
