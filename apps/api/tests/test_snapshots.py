import os
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.db.repository import SupabaseRepository, snapshots
from app.main import create_app
from app.silo.client import Silo
from app.silo.graph_builder import seed_graph


@pytest.fixture
def api():
    url = os.getenv("TEST_DATABASE_URL", "sqlite+aiosqlite:///:memory:")
    if "postgres" in url:
        assert "worldgraph_test" in url, "Only run against a disposable test database"
    config = Settings(
        database_url=url, supabase_url=None, supabase_service_role_key=None, silo_api_key=None
    )
    with TestClient(create_app(config)) as client:
        yield client


def graph():
    nodes, edges = seed_graph(2023, False)
    return {
        "label": "Q4 2023",
        "source": "catalog",
        "as_of_date": "2023-12-31",
        "backtest_year": 2023,
        "selic_rate": 13.75,
        "nodes_json": list(nodes.values()),
        "edges_json": edges,
        "silo_provenance": {"seed": 42},
    }


def create(api, resource, body):
    r = api.post("/api/" + resource, json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_round_trip_compare_and_links(api):
    s = graph()
    a = create(api, "snapshots", s)
    assert a["node_count"] == 16 and a["edge_count"] == len(s["edges_json"])
    path = "/api/snapshots/" + a["id"]
    assert api.get(path).json() == a
    assert api.get("/api/snapshots").json()[0]["id"] == a["id"]
    assert api.put(path, json={**s, "label": "Saved"}).json()["label"] == "Saved"
    s["nodes_json"][0]["z"] += 0.1
    next(e for e in s["edges_json"] if e["type"] == "provides_liquidity")["pruned"] = True
    next(e for e in s["edges_json"] if e["type"] == "co_holds_illiquid")["firesale"] = True
    b = create(api, "snapshots", s)
    diff = api.get("/api/snapshots/diff", params={"a": a["id"], "b": b["id"]}).json()
    assert diff["delta_z"]["amer3"] == 0.1
    assert len(diff["removed_edges"]) == len(diff["ignited"]) == 1
    sc = create(
        api,
        "scenarios",
        {
            "name": "Shock",
            "backtest_year": 2023,
            "initial_selic": 13.75,
            "parameters_json": {},
            "events_json": [{"step": 1, "type": "default_node", "target": "amer3", "value": 0}],
            "snapshot_id": a["id"],
        },
    )
    bm = create(
        api,
        "benchmarks",
        {
            "rollout_count": 50,
            "horizons": [1, 3, 6, 12],
            "snapshot_id": a["id"],
            "scenario_id": sc["id"],
            "gdd_worldgraph": {},
            "gdd_static": {},
            "gdd_hazard": {},
            "p_values": {},
            "phantom_recovery_rate": 0,
        },
    )
    assert api.delete(path).status_code == 204 and api.get(path).status_code == 404
    assert api.get("/api/scenarios/" + sc["id"]).json()["snapshot_id"] is None
    assert api.delete("/api/scenarios/" + sc["id"]).status_code == 204
    assert api.get("/api/benchmarks/" + bm["id"]).json()["scenario_id"] is None
    assert api.delete("/api/benchmarks/" + bm["id"]).status_code == 204
    assert api.delete("/api/snapshots/" + b["id"]).status_code == 204


def test_invalid_graph_is_rejected(api):
    s = graph()
    s["edges_json"][0]["target"] = "missing"
    assert api.post("/api/snapshots", json=s).status_code == 422
    assert api.get("/api/snapshots/" + str(uuid4())).status_code == 404
    assert (
        api.post(
            "/api/scenarios",
            json={
                "name": "Orphan",
                "backtest_year": 2023,
                "initial_selic": 10,
                "events_json": [],
                "parameters_json": {},
                "snapshot_id": str(uuid4()),
            },
        ).status_code
        == 409
    )


def test_proxy_header_and_validation(api):
    def handler(request):
        assert request.headers["Authorization"] == "Bearer fixture"
        assert "x-silo-token" not in request.headers
        return httpx.Response(200, json={"data": [{"id": "PETR4", "name": "Petrobras"}]})

    api.app.state.silo = Silo(httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    r = api.get("/api/silo/search/any?q=petrobras", headers={"X-Silo-Token": "fixture"})
    assert r.json()["entities"][0]["name"] == "Petrobras"
    assert "fixture" not in r.text
    assert api.get("/api/silo/graph?year=2022&as_of=2023-01-01").status_code == 422
    assert api.get("/api/silo/unlisted").status_code == 404


async def test_supabase_rest_adapter():
    db = SupabaseRepository("https://example.invalid", "fixture")
    await db.http.aclose()

    def handler(request):
        assert request.headers["apikey"] == "fixture"
        assert request.url.path == "/rest/v1/graph_snapshots"
        return httpx.Response(200, json=[{"label": "Prior"}])

    db.http = httpx.AsyncClient(
        base_url="https://example.invalid/rest/v1/",
        headers={"apikey": "fixture"},
        transport=httpx.MockTransport(handler),
    )
    assert (await db.get(snapshots, uuid4()))["label"] == "Prior"
    await db.close()


def test_manual_capture_preserves_coverage_and_rejects_fallback(api):
    def respond(request):
        assert request.headers.get("Authorization") == "Bearer fixture"
        if request.url.path.endswith("/macro/series"):
            return httpx.Response(
                200,
                json={
                    "data": [{"series": "SELIC_META", "value": 11.75, "reference_date": "2023-12-29"}]
                },
            )
        return httpx.Response(200, json={"data": []})

    api.app.state.silo = Silo(httpx.AsyncClient(transport=httpx.MockTransport(respond)))
    headers = {"X-Silo-Token": "fixture"}
    path = "/api/snapshots/capture"
    body = {"as_of": "2023-12-31"}
    assert api.post(path, json=body, headers=headers).status_code == 409
    result = api.post(path, json={**body, "allow_partial": True}, headers=headers)
    assert result.status_code == 201, result.text
    doc = result.json()
    assert doc["source"] == "silo_v2" and doc["silo_provenance"]["partial"]
    assert doc["selic_rate"] == 11.75 and doc["as_of_date"] == "2023-12-31"
    assert "fixture" not in result.text
    saved = api.get("/api/snapshots/" + doc["id"]).json()
    assert saved == doc
    assert api.post(path, json={"as_of": "2099-01-01"}).status_code == 422
    assert api.post(path, json={"as_of": "2017-01-01"}).status_code == 422
    api.app.state.silo = Silo(
        httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(403)))
    )
    assert api.post(path, json={**body, "allow_partial": True}).status_code == 503
    assert api.get("/api/snapshots").json()[0]["id"] == doc["id"]


def test_export_reports_missing_dependencies_and_snapshot(api, monkeypatch):
    import sys
    from uuid import uuid4

    monkeypatch.setitem(sys.modules, "torch", None)
    doc = create(api, "snapshots", graph())
    response = api.get(f"/api/snapshots/{doc['id']}/export/pyg")
    assert response.status_code == 503
    assert "requirements-pyg.txt" in response.json()["detail"]
    assert api.get(f"/api/snapshots/{uuid4()}/export/pyg").status_code == 404


def test_export_pyg_reconstructs_typed_nodes_and_edges(api):
    import io

    torch = pytest.importorskip("torch")
    pytest.importorskip("torch_geometric")
    from torch_geometric.data import HeteroData

    s = graph()
    s["source"] = "silo_v2"
    s["silo_provenance"] = {"partial": True, "other_metadata": "private-fixture"}
    s["nodes_json"][0].update(amount=None, realized=True)
    s["edges_json"][0]["pruned"] = True
    s["edges_json"][1].update(firesale=True, amount=None)
    doc = create(api, "snapshots", s)
    response = api.get(f"/api/snapshots/{doc['id']}/export/pyg")
    assert response.status_code == 200
    assert response.headers["content-disposition"].endswith('.pt"')
    assert response.headers["content-type"] == "application/octet-stream"
    assert b"private-fixture" not in response.content
    # The bytes were generated by our isolated test process.
    data = torch.load(io.BytesIO(response.content), map_location="cpu", weights_only=False)
    assert isinstance(data, HeteroData) and data.validate()
    assert data.snapshot_id == doc["id"] and data.as_of_date == "2023-12-31" and data.partial
    assert data.num_nodes == len(doc["nodes_json"]) and data.num_edges == len(doc["edges_json"])
    assert set(data.node_types) == {"issuer", "fund", "originator", "vehicle"}
    assert data["issuer"].ids[0] == "amer3" and data["issuer"].realized[0]
    assert data["issuer"].x[0, data.node_features.index("amount_known")] == 0
    assert "realized" not in data.node_features
    edges = {edge["id"]: edge for edge in s["edges_json"]}
    for src, rel, dst in data.edge_types:
        group = data[src, rel, dst]
        assert group.edge_index.dtype == torch.long and group.edge_index.shape == (2, len(group.ids))
        for i, edge_id in enumerate(group.ids):
            edge = edges[edge_id]
            assert data[src].ids[group.edge_index[0, i]] == edge["source"]
            assert data[dst].ids[group.edge_index[1, i]] == edge["target"]
            assert rel == edge["type"]
            assert bool(group.active_mask[i]) == (not edge["pruned"])
            expected = 0 if edge["pruned"] else edge["weight"] * (2.5 if edge["firesale"] else 1)
            assert group.edge_weight[i].item() == pytest.approx(expected)
            assert torch.isfinite(group.edge_attr).all()
