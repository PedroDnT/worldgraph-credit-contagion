from datetime import date, datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.encoders import jsonable_encoder
from pydantic import Field, ValidationError

from app.db.models import Document, Name, Snapshot
from app.db.repository import snapshots
from app.pyg import export_pyg
from app.routers.silo import Token
from app.silo.graph_builder import CATALOG, build_graph

router = APIRouter(prefix="/api/snapshots", tags=["snapshots"])


class Capture(Document):
    as_of: date | None = None
    label: Name | None = None
    issuer: str = Field(default="LIGT3", pattern="^[A-Za-z0-9]{3,14}$")
    fidc: str = Field(default="43616756000172", pattern="^[0-9]{14}$")
    allow_partial: bool = False


@router.post("/capture", status_code=201)
async def capture(request: Request, body: Capture, token: Token = ""):
    """Fetch and save a dated observation without changing the open simulation."""
    today = datetime.now(ZoneInfo("America/Sao_Paulo")).date()
    cutoff = body.as_of or today
    if cutoff > today or str(cutoff.year) not in CATALOG["years"]:
        raise HTTPException(422, "Choose a supported catalog date through today in São Paulo.")
    graph = await build_graph(request.app.state.silo, cutoff.year, cutoff, token, body.issuer, body.fidc)
    if graph["source"] != "silo_v2":
        raise HTTPException(503, "No eligible SILO observations. The offline catalog was not saved.")
    if graph["silo_provenance"]["partial"] and not body.allow_partial:
        raise HTTPException(
            409, "SILO coverage is partial. Inspect the preview or explicitly set allow_partial to true."
        )
    try:
        doc = Snapshot(label=body.label or f"SILO · {cutoff}", **jsonable_encoder(graph))
    except ValidationError:
        raise HTTPException(502, "SILO returned an invalid graph. Nothing was saved.") from None
    return await request.app.state.repo.save(snapshots, doc)


@router.get(
    "/{key}/export/pyg",
    response_class=Response,
    responses={
        200: {
            "content": {"application/octet-stream": {"schema": {"type": "string", "format": "binary"}}}
        }
    },
)
async def download_pyg(request: Request, key: UUID):
    """Download a saved snapshot as a PyG HeteroData object."""
    snapshot = await request.app.state.repo.get(snapshots, key)
    data = await run_in_threadpool(export_pyg, snapshot)
    return Response(
        content=data,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="worldgraph-{key}.pt"',
            "Cache-Control": "private, no-store",
        },
    )
