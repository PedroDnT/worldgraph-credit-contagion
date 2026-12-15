from datetime import UTC, datetime
from uuid import UUID, uuid4

import httpx
import sqlalchemy as sa
from fastapi import HTTPException
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.ext.asyncio import create_async_engine

from app.config import Settings
from app.db.models import Document, Snapshot

metadata = sa.MetaData()
payload = sa.JSON().with_variant(JSONB(), "postgresql")
uuid = sa.Uuid(as_uuid=True)


def table(name, *columns):
    return sa.Table(
        name,
        metadata,
        sa.Column("id", uuid, primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        *columns,
    )


def fk(field, target):
    return sa.Column(field, uuid, sa.ForeignKey(target + ".id", ondelete="SET NULL"))


snapshots = table(
    "graph_snapshots",
    sa.Column("label", sa.Text),
    sa.Column("source", sa.Text),
    sa.Column("as_of_date", sa.Date),
    sa.Column("backtest_year", sa.Integer),
    sa.Column("selic_rate", sa.Float),
    sa.Column("node_count", sa.Integer),
    sa.Column("edge_count", sa.Integer),
    sa.Column("nodes_json", payload),
    sa.Column("edges_json", payload),
    sa.Column("silo_provenance", payload),
)
scenarios = table(
    "scenarios",
    sa.Column("name", sa.Text),
    sa.Column("description", sa.Text),
    sa.Column("backtest_year", sa.Integer),
    sa.Column("initial_selic", sa.Float),
    sa.Column("parameters_json", payload),
    sa.Column("events_json", payload),
    fk("snapshot_id", "graph_snapshots"),
)
benchmarks = table(
    "benchmark_runs",
    fk("snapshot_id", "graph_snapshots"),
    fk("scenario_id", "scenarios"),
    sa.Column("rollout_count", sa.Integer),
    sa.Column("horizons", sa.JSON().with_variant(ARRAY(sa.Integer), "postgresql")),
    sa.Column("gdd_worldgraph", payload),
    sa.Column("gdd_static", payload),
    sa.Column("gdd_hazard", payload),
    sa.Column("p_values", payload),
    sa.Column("backtest_f1", sa.Float),
    sa.Column("phantom_recovery_rate", sa.Float),
)


def fields(doc: Document, json_mode=False):
    values = doc.model_dump(mode="json" if json_mode else "python")
    if isinstance(doc, Snapshot):
        values.update(node_count=len(doc.nodes_json), edge_count=len(doc.edges_json))
    return values


def one(rows):
    if not rows:
        raise HTTPException(404, "Record not found")
    return rows[0]


class SQLRepository:
    def __init__(self, url: str):
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                url = url.replace(prefix, "postgresql+asyncpg://", 1)
        self.engine = create_async_engine(url, hide_parameters=True, pool_pre_ping=True)
        self.kind = self.engine.dialect.name
        if self.kind == "sqlite":

            @sa.event.listens_for(self.engine.sync_engine, "connect")
            def enable_fk(conn, _):
                conn.execute("PRAGMA foreign_keys=ON")

    async def start(self):
        async with self.engine.begin() as conn:
            if self.kind == "sqlite":
                await conn.run_sync(metadata.create_all)
            else:
                # A configured remote must be deliberately migrated, never silently replaced.
                for resource in metadata.sorted_tables:
                    await conn.execute(sa.select(resource).limit(0))

    async def close(self):
        await self.engine.dispose()

    async def execute(self, query):
        try:
            async with self.engine.begin() as conn:
                rows = (await conn.execute(query)).mappings().all()
                return [dict(row) for row in rows]
        except sa.exc.IntegrityError:
            raise HTTPException(409, "Invalid link or duplicate record") from None

    async def list(self, t, limit, offset):
        return await self.execute(
            sa.select(t).order_by(t.c.created_at.desc(), t.c.id.desc()).limit(limit).offset(offset)
        )

    async def get(self, t, key: UUID):
        return one(await self.execute(sa.select(t).where(t.c.id == key)))

    async def save(self, t, doc, key: UUID | None = None):
        query = (
            t.update().where(t.c.id == key)
            if key
            else t.insert().values(id=uuid4(), created_at=datetime.now(UTC))
        )
        return one(await self.execute(query.values(**fields(doc)).returning(t)))

    async def delete(self, t, key):
        one(await self.execute(t.delete().where(t.c.id == key).returning(t.c.id)))


class SupabaseRepository:
    kind = "supabase"

    def __init__(self, url: str, key: str):
        self.http = httpx.AsyncClient(
            base_url=url.rstrip("/") + "/rest/v1/",
            timeout=15,
            headers={"apikey": key, "Authorization": "Bearer " + key, "Prefer": "return=representation"},
        )

    async def start(self):
        for t in metadata.sorted_tables:
            await self.query("GET", t, {"select": "id", "limit": "1"})

    async def close(self):
        await self.http.aclose()

    async def query(self, method, t, params, doc=None):
        try:
            res = await self.http.request(
                method, t.name, params=params, json=fields(doc, True) if doc else None
            )
            if res.status_code == 409:
                raise HTTPException(409, "Invalid link or duplicate record")
            res.raise_for_status()
            return res.json()
        except (httpx.HTTPError, ValueError):
            raise HTTPException(502, "Supabase request failed") from None

    async def list(self, t, limit, offset):
        return await self.query(
            "GET", t, {"order": "created_at.desc,id.desc", "limit": limit, "offset": offset}
        )

    async def get(self, t, key):
        return one(await self.query("GET", t, {"id": f"eq.{key}"}))

    async def save(self, t, doc, key=None):
        return one(
            await self.query("PATCH" if key else "POST", t, {"id": f"eq.{key}"} if key else {}, doc)
        )

    async def delete(self, t, key):
        one(await self.query("DELETE", t, {"id": f"eq.{key}"}))


def repository(config: Settings):
    if config.database_url:
        return SQLRepository(config.database_url.get_secret_value())
    if config.supabase_url and config.supabase_service_role_key:
        return SupabaseRepository(
            config.supabase_url, config.supabase_service_role_key.get_secret_value()
        )
    return SQLRepository(f"sqlite+aiosqlite:///{config.sqlite_path}")
