"""Assemble dated observations without turning unobserved counterparties into real exposures."""

import asyncio
import json
import math
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from itertools import combinations
from zoneinfo import ZoneInfo

from app.config import CATALOG_PATH
from app.silo.client import Result, Silo

CATALOG = json.loads(CATALOG_PATH.read_text())
MAX_NODES = 250
MAX_EDGES = 1000


def number(value, default=0.0):
    try:
        v = float(value)
        return v if math.isfinite(v) else default
    except (ValueError, TypeError):
        return default


def millions(value):
    return abs(number(value)) / 1_000_000 if value is not None else None


def eligible(row: dict, cutoff: date) -> bool:
    # Publication time, when supplied, is an additional bound on the observation date.
    dates = [
        row.get(k)
        for k in (
            "period",
            "reference_date",
            "publication_date",
            "delivery_date",
            "holdings_period",
            "flow_through",
            "last_month",
            "window_to",
            "available_date",
            "available_at",
            "as_of",
            "landed_at",
        )
    ]
    try:
        observed = [date.fromisoformat(str(d)[:10]) for d in dates if d]
        return bool(observed) and max(observed) <= cutoff
    except ValueError:
        return False


def seed_graph(year: int, full: bool):
    nodes = {}
    for n in CATALOG["nodes"]:
        if full or n["core"]:
            nodes[n["id"]] = dict(
                n, z=n["baseZ"], h=n["baseZ"], ever=False, origin="catalog", realized=False
            )
    edges = [
        dict(e, pruned=False, firesale=False, origin="catalog")
        for e in CATALOG["edges"]
        if e["source"] in nodes and e["target"] in nodes
    ]
    return nodes, edges


def observed_entity(key: str, name: str, kind: str, source: str, amount=None, stress=0.18):
    # Financial model priors are explicit, even for a real identifier.
    return {
        "id": key,
        "name": name[:180],
        "type": kind,
        "sector": "SILO",
        "core": False,
        "baseLev": 2.5,
        "baseLiq": 1,
        "baseCov": 20,
        "baseZ": stress,
        "exposureWeight": max(0.1, number(amount, 400) / 400),
        "amount": amount,
        "z": stress,
        "h": stress,
        "ever": stress >= 0.85,
        "origin": source,
        "realized": False,
    }


def search_entities(rows: list[dict]):
    result = {}
    for row in rows:
        if not row.get("id") or not row.get("name"):
            continue
        asset = str(row.get("asset_class", "")).lower()
        kind = (
            "vehicle"
            if "fidc" in asset
            else "fund"
            if asset in {"fund", "fi", "fii", "fundo", "fund_class"}
            else "issuer"
        )
        key = f"{kind}:{row.get('cnpj') or row['id']}"
        result[key] = observed_entity(key, str(row["name"]), kind, "search/any")
    return list(result.values())


def assemble(results: dict[str, Result], cutoff: date):
    year = cutoff.year
    data = {k: [r for r in v.rows if eligible(r, cutoff)] for k, v in results.items()}
    regime = CATALOG["years"][str(year)]
    rates = sorted(
        (
            r
            for r in data.get("macro/series", [])
            if r.get("series") == "SELIC_META" and 0 < number(r.get("value")) < 50
        ),
        key=lambda r: r.get("reference_date", ""),
    )
    selic = number(rates[-1]["value"]) if rates else regime["selic"]
    nodes, edges = seed_graph(year, False)
    positions = defaultdict(set)
    edge_keys = set()
    truncated = False

    def add(key, name, kind, source, amount=None, z=0.18):
        nonlocal truncated
        if key not in nodes:
            if len(nodes) >= MAX_NODES:
                truncated = True
                return
            nodes[key] = observed_entity(key, str(name), kind, source, amount, z)

    def link(a, b, kind, source, amount=None, weight=0.35):
        nonlocal truncated
        if a not in nodes or b not in nodes or a == b or (a, b, kind, source) in edge_keys:
            return
        if len(edges) >= MAX_EDGES:
            truncated = True
            return
        edge_keys.add((a, b, kind, source))
        edges.append(
            {
                "id": f"live{len(edges)}",
                "source": a,
                "target": b,
                "type": kind,
                "weight": weight,
                "amount": amount,
                "pruned": False,
                "firesale": False,
                "origin": source,
            }
        )

    marks = {
        str(r["instrument_id"]): number(r.get("peer_range_bps_of_median"))
        for r in data.get("screens/mark-dispersion", [])
        if r.get("instrument_id")
    }
    for r in data.get("screens/forced-sellers", []):
        if not r.get("instrument_id"):
            continue
        paper = str(r["instrument_id"])
        security = "paper:" + paper
        add(
            security,
            paper,
            "issuer",
            "screens/forced-sellers",
            z=min(0.7, 0.2 + marks.get(paper, 0) / 10000),
        )
        for holder in r.get("holders") or []:
            if not isinstance(holder, dict) or not holder.get("class_cnpj"):
                continue
            fund = "fund:" + str(holder["class_cnpj"])
            amount = millions(holder.get("market_value_brl"))
            add(
                fund,
                "Fund " + fund[5:],
                "fund",
                "screens/forced-sellers",
                z=min(0.8, 0.2 + abs(number(holder.get("outflow_30d_pct"))) / 100),
            )
            link(security, fund, "holds_debt", "screens/forced-sellers", amount)
            positions[(paper, r.get("holdings_period"))].add(fund)

    for r in data.get("funds/debentures", []):
        if not r.get("cnpj") or not r.get("issuer_id") or r.get("issuer_kind") == "PF":
            continue
        fund = "fund:" + str(r["cnpj"])
        ticks = [str(t).lower() for t in r.get("issuer_tickers") or []]
        issuer = next((t for t in ticks if t in nodes), "issuer:" + str(r["issuer_id"]))
        paper = r.get("titulo_cetip")
        add(issuer, r.get("issuer") or issuer, "issuer", "funds/debentures")
        add(fund, "Fund " + fund[5:], "fund", "funds/debentures")
        link(issuer, fund, "holds_debt", "funds/debentures", millions(r.get("vl_merc_pos_final")))
        if paper:
            positions[(str(paper), r.get("period"))].add(fund)
    for (paper, _), funds in positions.items():
        for a, b in combinations(sorted(funds), 2):
            link(
                a,
                b,
                "co_holds_illiquid",
                "shared paper (inferred)",
                weight=min(0.8, 0.2 + marks.get(paper, 0) / 10000),
            )

    for r in data.get("screens/delinquency-drivers", []):
        if not r.get("cnpj"):
            continue
        add(
            "vehicle:" + str(r["cnpj"]),
            r.get("fund_name") or r["cnpj"],
            "vehicle",
            "screens/delinquency-drivers",
            millions(r.get("nav_end")),
            min(0.8, 0.15 + abs(number(r.get("rate_end"))) / 100),
        )
    for route in ("fidc/cedentes", "fidc/sacados"):
        for r in data.get(route, []):
            if not r.get("cnpj"):
                continue
            vehicle = "vehicle:" + str(r["cnpj"])
            add(vehicle, "FIDC " + str(r["cnpj"]), "vehicle", route)
            if route == "fidc/cedentes":
                if not r.get("cedente_id") or len(str(r["cedente_id"])) == 11:
                    continue
                key = "originator:" + str(r["cedente_id"])
                add(key, "Cedente " + key.split(":")[1], "originator", route)
                link(
                    key,
                    vehicle,
                    "owes_receivable",
                    route,
                    weight=min(1, max(0.01, number(r.get("share_pct"), 35) / 100)),
                )
            elif r.get("seq") is not None:
                key = f"rank:{r['cnpj']}:{r.get('period')}:{r['seq']}"
                value = millions(r.get("valor"))
                add(key, "Anonymous debtor #" + str(r["seq"]), "originator", route, value)
                link(key, vehicle, "owes_receivable", route, value)

    # A monthly filing by a distressed company is not a new default. Match only exact IDs
    # and explicit initiation dates. Court notices without a debtor ID remain metadata.
    identities = {
        "issuer:" + str(r["issuer_id"]): next(
            (str(t).lower() for t in r.get("issuer_tickers") or [] if str(t).lower() in nodes),
            "issuer:" + str(r["issuer_id"]),
        )
        for r in data.get("funds/debentures", [])
        if r.get("issuer_id")
    }
    matched = set()
    for route in ("events/judicial-recovery", "events/rj-cases"):
        for r in data.get(route, []):
            cnpj = str(r.get("cnpj") or "")
            key = identities.get("issuer:" + cnpj, "issuer:" + cnpj)
            initiation = str(r.get("cadastro_status_since") or "")
            if (
                key in nodes
                and "RECUPERA" in str(r.get("cadastro_status", "")).upper()
                and str(year) + "-01-01" <= initiation <= cutoff.isoformat()
            ):
                nodes[key]["realized"] = True
                matched.add(key)

    live = bool(rates or any(n["origin"] != "catalog" for n in nodes.values()) or matched)
    if not live:
        nodes, edges = seed_graph(year, True)
        for shock in regime["seedShocks"]:
            n = nodes[shock["id"]]
            n.update(h=shock["z"], z=shock["z"], ever=shock["z"] >= 0.85)
        for n in nodes.values():
            n["realized"] = n["id"] in regime["realizedDefaults"]
    freshness = {
        str(row["dataset"]): row.get("data_through")
        for row in results.get("coverage/freshness", Result([])).rows
        if row.get("dataset")
    }
    meta = {
        k: {**v.meta(), "accepted": len(data[k]) if k != "coverage/freshness" else len(v.rows)}
        for k, v in results.items()
    }
    partial = (
        truncated
        or not live
        or any(
            m["partial"] or m["accepted"] < m["row_count"] or not m["accepted"] for m in meta.values()
        )
    )
    return {
        "source": "silo_v2" if live else "catalog",
        "as_of_date": cutoff,
        "backtest_year": year,
        "selic_rate": selic,
        "nodes_json": list(nodes.values()),
        "edges_json": edges,
        "silo_provenance": {
            "as_of": cutoff,
            "partial": partial,
            "feeds": meta,
            "freshness": freshness,
            "retrieved_at": datetime.now(UTC),
            "selic_source": "SILO" if rates else "catalog",
            "row_count": sum(m["accepted"] for m in meta.values()),
            "matched_rj": len(matched),
            "modeled_edges": sum(e["origin"] == "catalog" for e in edges),
            "truncated": truncated,
            "observation_basis": "Reporting dates. Original release dates are not available for every series.",
        },
    }


async def build_graph(silo: Silo, year: int, as_of: date | None, token: str, issuer: str, fidc: str):
    today = datetime.now(ZoneInfo("America/Sao_Paulo")).date()
    cutoff = min(as_of or date(year, 12, 31), today)
    end = cutoff.isoformat()
    window = {"from": f"{year}-01-01", "to": end, "limit": "25"}
    month = {"from": cutoff.replace(day=1).isoformat(), "to": end, "limit": "15"}
    queries = {
        "macro/series": {
            "series": "SELIC_META",
            "from": (cutoff - timedelta(days=6)).isoformat(),
            "to": end,
            "limit": "7",
        },
        "coverage/freshness": {"limit": "50"},
        "funds/debentures": {**month, "holding": issuer},
        "events/judicial-recovery": window,
        "events/rj-cases": window,
        "fidc/cedentes": {**month, "cnpj": fidc},
        "fidc/sacados": {**month, "cnpj": fidc},
    }
    if cutoff >= date(2025, 12, 1):
        queries["screens/delinquency-drivers"] = {
            "date": end,
            "driver": "consistent_worsening",
            "limit": "10",
        }
    # The two screens only support the latest vintage. Never fetch them for a past date.
    if cutoff == today:
        queries["screens/forced-sellers"] = {"asset_type": "debenture", "limit": "15"}
        queries["screens/mark-dispersion"] = {"asset_type": "debenture", "limit": "15"}
    results = {}
    for i in range(0, len(queries), 3):
        keys = list(queries)[i : i + 3]
        results.update(zip(keys, await asyncio.gather(*(silo.get(k, queries[k], token) for k in keys))))
    graph = assemble(results, cutoff)
    graph["silo_provenance"]["queries"] = queries
    return graph
