from contextlib import asynccontextmanager
from importlib.util import find_spec

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import Settings
from app.db.repository import repository
from app.routers import archive, gdd, resources, silo
from app.silo.client import Silo


def create_app(config: Settings | None = None):
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        settings = config or Settings()
        app.state.repo = repository(settings)
        try:
            await app.state.repo.start()
            async with httpx.AsyncClient(timeout=12, follow_redirects=False) as http:
                app.state.silo = Silo(
                    http, settings.silo_api_key.get_secret_value() if settings.silo_api_key else ""
                )
                yield
        finally:
            await app.state.repo.close()

    app = FastAPI(title="WorldGraph Credit Contagion", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Content-Type", "X-Silo-Token"],
    )

    @app.exception_handler(RequestValidationError)
    async def errors(_request: Request, exc: RequestValidationError):
        # Exclude raw inputs, including request header values.
        issues = [{"loc": e["loc"], "msg": e["msg"]} for e in exc.errors()]
        return JSONResponse({"detail": issues}, status_code=422)

    @app.get("/api/health")
    async def health(request: Request):
        return {
            "ok": True,
            "storage": request.app.state.repo.kind,
            "pyg_export": all(find_spec(name) is not None for name in ("torch", "torch_geometric")),
        }

    app.include_router(silo.router)
    app.include_router(archive.router)
    app.include_router(resources.router)
    app.include_router(gdd.router)
    return app


app = create_app()
