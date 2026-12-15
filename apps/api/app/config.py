from pathlib import Path

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings

CATALOG_PATH = Path(__file__).resolve().parents[3] / "packages/worldgraph-engine/src/catalog.json"
SILO_BASE = "https://zcjbtpxuhdekpwcxmepn.supabase.co/functions/v1/silo-api/v2/"


class Settings(BaseSettings):
    sqlite_path: str = "worldgraph.sqlite3"
    database_url: SecretStr | None = None
    supabase_url: str | None = None
    supabase_service_role_key: SecretStr | None = None
    silo_api_key: SecretStr | None = None

    @model_validator(mode="after")
    def complete_config(self):
        if not self.database_url and bool(self.supabase_url) != bool(self.supabase_service_role_key):
            raise ValueError("Supabase requires both its URL and a server key")
        if self.supabase_url and not self.supabase_url.startswith("https://"):
            raise ValueError("Use HTTPS for Supabase")
        return self
