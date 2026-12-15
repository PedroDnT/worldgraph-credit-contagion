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
