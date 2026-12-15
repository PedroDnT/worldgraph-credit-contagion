"""Public Vercel entry point. Never initialize the private workspace repository."""
import sys
from pathlib import Path

import httpx
from fastapi import FastAPI, Query, Request, Response
from fastapi.responses import JSONResponse

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "apps/api"))

from app.routers import gdd, silo
from app.silo.client import Silo

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def public_access(request: Request, call_next):
    if request.url.path.startswith("/api/silo/"):
        if request.url.path not in {"/api/silo/graph", "/api/silo/search/any"}:
            return JSONResponse({"detail": "Unavailable"}, 404)
        if "x-silo-token" in request.headers:
            return JSONResponse({"detail": "Anonymous preview only"}, 403)
    return await call_next(request)


@app.get("/api/health")
def health():
    return {"ok": True, "storage": "This browser", "pyg_export": False}


app.state.silo = Silo(httpx.AsyncClient(timeout=12, follow_redirects=False, trust_env=False))


@app.get("/api/silo/search/any")
async def search(response: Response, q: str = Query(min_length=1, max_length=120)):
    # Only pass search parameters to SILO. Rewrites can add routing parameters.
    result = await app.state.silo.get("search/any", {"q": q, "limit": "10"})
    response.status_code = result.status
    return {"entities": silo.search_entities(result.rows), "meta": result.meta()}


app.include_router(silo.router)
app.include_router(gdd.router)
