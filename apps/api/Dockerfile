FROM python:3.11-slim
COPY --from=ghcr.io/astral-sh/uv:0.12.23 /uv /bin/uv
WORKDIR /repo/apps/api
COPY apps/api/pyproject.toml apps/api/uv.lock ./
RUN uv sync --frozen --no-dev --no-cache
ARG WITH_PYG=false
COPY apps/api/requirements-pyg.txt ./
RUN if [ "$WITH_PYG" = "true" ]; then uv pip install --no-cache --torch-backend=cpu -r requirements-pyg.txt; fi
COPY packages/worldgraph-engine/src/catalog.json /repo/packages/worldgraph-engine/src/catalog.json
COPY apps/api/app app
RUN useradd -r -m worldgraph && mkdir /data && chown worldgraph /data
USER worldgraph
CMD [".venv/bin/uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
