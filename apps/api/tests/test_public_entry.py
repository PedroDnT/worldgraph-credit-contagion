from pathlib import Path
from runpy import run_path

from fastapi.testclient import TestClient


def test_vercel_exposes_only_anonymous_calculations():
    entry = Path(__file__).resolve().parents[3] / "api/index.py"
    with TestClient(run_path(str(entry))["app"]) as client:
        assert client.get("/api/health").json()["storage"] == "This browser"
        for path in ["snapshots", "scenarios", "benchmarks", "snapshots/capture", "silo/coverage"]:
            assert client.get("/api/" + path).status_code == 404
            assert client.post("/api/" + path, json={}).status_code == 404
        assert client.post("/api/gdd/evaluate", json={}).status_code == 422
        response = client.get("/api/silo/graph?year=2023", headers={"X-Silo-Token": "test"})
        assert response.status_code == 403


def test_search_excludes_routing_parameters(monkeypatch):
    from app.silo.client import Result

    async def lookup(route, params):
        assert route == "search/any"
        assert params == {"q": "PETR4", "limit": "10"}
        return Result([])

    app = run_path(str(Path(__file__).resolve().parents[3] / "api/index.py"))["app"]
    monkeypatch.setattr(app.state.silo, "get", lookup)
    with TestClient(app) as client:
        assert client.get("/api/silo/search/any?q=PETR4&path=silo/search/any").status_code == 200
