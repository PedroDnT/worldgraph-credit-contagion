from uuid import UUID

from fastapi import APIRouter, Query, Request, Response

from app.db import models
from app.db import repository as db

router = APIRouter(prefix="/api")


def compare(a, b):
    def active(graph):
        return {(e["source"], e["target"], e["type"]): e for e in graph["edges_json"] if not e["pruned"]}

    left, right = active(a), active(b)
    before = {n["id"]: n["z"] for n in a["nodes_json"]}
    after = {n["id"]: n["z"] for n in b["nodes_json"]}
    return {
        "added_nodes": sorted(after.keys() - before.keys()),
        "removed_nodes": sorted(before.keys() - after.keys()),
        "delta_z": {i: round(after[i] - before[i], 6) for i in sorted(before.keys() & after.keys())},
        "removed_edges": [left[k] for k in sorted(left.keys() - right.keys())],
        "added_edges": [right[k] for k in sorted(right.keys() - left.keys())],
        "ignited": [
            right[k]
            for k in sorted(right.keys() & left.keys())
            if right[k]["firesale"] and not left[k]["firesale"]
        ],
    }


@router.get("/snapshots/diff", tags=["snapshots"])
async def diff(request: Request, a: UUID, b: UUID):
    repo = request.app.state.repo
    return compare(await repo.get(db.snapshots, a), await repo.get(db.snapshots, b))


def resources(name, table, schema):
    routes = APIRouter(prefix="/" + name, tags=[name])

    @routes.get("")
    async def listing(
        request: Request, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)
    ):
        return await request.app.state.repo.list(table, limit, offset)

    @routes.post("", status_code=201)
    async def create(request: Request, body: schema):
        return await request.app.state.repo.save(table, body)

    @routes.get("/{key}")
    async def read(request: Request, key: UUID):
        return await request.app.state.repo.get(table, key)

    @routes.put("/{key}")
    async def update(request: Request, key: UUID, body: schema):
        return await request.app.state.repo.save(table, body, key)

    @routes.delete("/{key}", status_code=204)
    async def delete(request: Request, key: UUID):
        await request.app.state.repo.delete(table, key)
        return Response(status_code=204)

    router.include_router(routes)


resources("snapshots", db.snapshots, models.Snapshot)
resources("scenarios", db.scenarios, models.Scenario)
resources("benchmarks", db.benchmarks, models.Benchmark)
