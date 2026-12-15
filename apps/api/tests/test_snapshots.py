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
