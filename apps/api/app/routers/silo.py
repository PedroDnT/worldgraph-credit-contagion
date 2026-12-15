from datetime import date, datetime
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Header, HTTPException, Query, Request, Response

from app.silo.graph_builder import build_graph, search_entities

router = APIRouter(prefix="/api/silo", tags=["SILO"])
Token = Annotated[str, Header(alias="X-Silo-Token", max_length=8192)]


@router.get("/graph")
async def graph(
    request: Request,
    year: int = Query(ge=2022, le=2026),
    as_of: date | None = None,
    issuer: str = Query(default="LIGT3", pattern="^[A-Za-z0-9]{3,14}$"),
    fidc: str = Query(default="43616756000172", pattern="^[0-9]{14}$"),
    token: Token = "",
):
    today = datetime.now(ZoneInfo("America/Sao_Paulo")).date()
    if year > today.year or (as_of and as_of > today):
        raise HTTPException(422, "SILO cannot read future observations")
    if as_of and as_of.year != year:
        raise HTTPException(422, "Choose a date within the selected year")
    return await build_graph(request.app.state.silo, year, as_of, token, issuer, fidc)


@router.get("/{route:path}")
async def operation(route: str, request: Request, response: Response, token: Token = ""):
    params = dict(request.query_params)
    if any(
        k.lower() in {"authorization", "token", "key", "apikey", "api_key", "x-silo-token"}
        for k in params
    ):
        raise HTTPException(400, "Use the X-Silo-Token header")
    result = await request.app.state.silo.get(route, params, token)
    response.status_code = result.status
    if result.retry_after:
        response.headers["Retry-After"] = str(result.retry_after)
    return {
        "data": result.rows,
        "meta": result.meta(),
        "entities": search_entities(result.rows) if route == "search/any" else [],
    }
