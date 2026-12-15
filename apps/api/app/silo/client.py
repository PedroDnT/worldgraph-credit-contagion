import hashlib
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import Any

import httpx

from app.config import SILO_BASE

OPERATIONS = {
    "macro/series",
    "search/any",
    "coverage/freshness",
    "coverage",
    "screens/forced-sellers",
    "screens/delinquency-drivers",
    "screens/mark-dispersion",
    "fidc/cedentes",
    "fidc/sacados",
    "funds/debentures",
    "events/judicial-recovery",
    "events/rj-cases",
}


@dataclass(frozen=True)
class Result:
    rows: list[dict[str, Any]]
    status: int = 200
    partial: bool = False
    as_of: str | None = None
    error: str | None = None
    retry_after: int | None = None
    next_cursor: str | None = None

    def meta(self):
        return {
            "status": self.status,
            "partial": self.partial,
            "as_of": self.as_of,
            "row_count": len(self.rows),
            "error": self.error,
            "retry_after": self.retry_after,
            "next_cursor": self.next_cursor,
        }


class Silo:
    def __init__(self, http: httpx.AsyncClient, api_key: str = "", ttl: float = 90):
        self.http = http
        self.api_key = api_key
        self.ttl = ttl
        self.cache: OrderedDict[tuple, tuple[float, Result]] = OrderedDict()
        self.cooldown: dict[bytes, float] = {}

    async def get(self, route: str, params: dict[str, str], token: str = "") -> Result:
        if route not in OPERATIONS:
            return Result([], 404, True, error="unknown_operation")
        auth = (token.strip() or self.api_key).removeprefix("Bearer ").strip()
        identity = hashlib.sha256(auth.encode()).digest()
        key = (identity, route, tuple(sorted(params.items())))
        now = time.monotonic()
        if key in self.cache and self.cache[key][0] > now:
            return self.cache[key][1]
        remaining = self.cooldown.get(identity, 0) - now
        if remaining > 0:
            return Result([], 429, True, error="rate_limited", retry_after=int(remaining) + 1)
        headers = {"Authorization": f"Bearer {auth}"} if auth else {}
        try:
            response = await self.http.get(SILO_BASE + route, params=params, headers=headers)
            if response.status_code == 429:
                raw = response.headers.get("retry-after", "")
                seconds = int(raw) if raw.isdigit() and len(raw) < 9 else 60
                self.cooldown = {k: v for k, v in self.cooldown.items() if v > now}
                self.cooldown[identity] = now + seconds
                return Result([], 429, True, error="rate_limited", retry_after=seconds)
            if not response.is_success:
                code = {401: "unauthorized", 402: "payment_required", 403: "restricted"}.get(
                    response.status_code, "upstream_error"
                )
                return Result([], response.status_code, True, error=code)
            body = response.json()
            rows = body.get("data")
            meta = body.get("meta") or {}
            if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
                return Result([], 502, True, error="invalid_payload")
            continuation = body.get("next_page_url") or meta.get("next_page_url")
            cursor = httpx.URL(continuation).params.get("cursor") if continuation else None
            partial = bool(
                continuation
                or meta.get("partial")
                or body.get("partial")
                or any(r.get("truncated") for r in rows)
            )
            result = Result(
                rows,
                partial=partial,
                as_of=meta.get("as_of") or meta.get("data_through"),
                next_cursor=cursor,
            )
        except (httpx.HTTPError, ValueError, AttributeError, TypeError):
            return Result([], 503, True, error="unavailable")
        self.cache[key] = (now + self.ttl, result)
        while len(self.cache) > 128:
            self.cache.popitem(last=False)
        return result
