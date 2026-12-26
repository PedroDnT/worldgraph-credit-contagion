"""Trace disclosed fund holdings using the frozen crisis debt positions as anchors."""

import argparse
import csv
import gzip
import hashlib
import json
import math
import re
import subprocess
import zipfile
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "test-results"
CVM = "https://dados.cvm.gov.br/dados/FI/DOC/"
MATERIAL_BPS = (10, 25, 50)
MAX_HOPS = 3


@dataclass(frozen=True)
class Event:
    folder: str
    month: str
    snapshot: str
    cutoff: str
    ticker: str
    start: str
    end: str
    cda: str
    cache: str


EVENTS = (
    Event(
        "americanas",
        "202212",
        "2022-12-31",
        "2023-01-10",
        "AMER3",
        "2023-01-11",
        "2023-01-19",
        "HIST/cda_fi_2022.zip",
        "discovery",
    ),
    Event(
        "light",
        "202303",
        "2023-03-31",
        "2023-04-10",
        "LIGT3",
        "2023-04-10",
        "2023-04-18",
        "cda_fi_202303.zip",
        "light",
    ),
    Event(
        "agrogalaxy",
        "202408",
        "2024-08-31",
        "2024-09-17",
        "AGXY3",
        "2024-09-17",
        "2024-09-25",
        "cda_fi_202408.zip",
        "agro",
    ),
)


@dataclass(frozen=True)
class Fund:
    name: str
    nav: float
    document: str
    delivered: str


@dataclass(frozen=True)
class Route:
    chain: tuple
    exposure: float
    inferred: bool
    gross_above_nav: bool


def archive(relative, cache_dir, sources):
    url = CVM + relative
    file = cache_dir / relative.split("/")[-1]
    cache_dir.mkdir(parents=True, exist_ok=True)
    if not file.exists():
        partial = file.with_suffix(".part")
        subprocess.run(
            ["curl", "-fsSL", "--retry", "2", "--max-time", "240", url, "-o", partial],
            check=True,
        )
        partial.replace(file)
    with file.open("rb") as stream:
        sources[url] = hashlib.file_digest(stream, "sha256").hexdigest()
    return zipfile.ZipFile(file)


def records(archive, member, *filters):
    with archive.open(member) as stream:
        # CVM uses one physical record per line. An unmatched quote in a
        # text field must not consume subsequent records.
        header = next(stream).decode("latin1").rstrip().split(";")
        for line in stream:
            if any(needle not in line for needle in filters):
                continue
            fields = next(csv.reader([line.decode("latin1")], delimiter=";"))
            if len(fields) != len(header):
                raise ValueError(f"Unexpected field count in {member}")
            yield dict(zip(header, fields, strict=True))


def id_of(row, *fields):
    for field in fields:
        key = re.sub(r"[./-]", "", (row.get(field) or "").strip())
        if 11 <= len(key) <= 14 and key.isdecimal() and int(key):
            return key.zfill(14)
    return ""


def positive(value):
    value = float(value or 0)
    return value if math.isfinite(value) and value > 0 else 0


def anchors(event, sources):
    folder = ROOT / "research" / event.folder
    path = folder / (
        "inputs.json" if event.folder == "agrogalaxy" else "inputs.json.gz"
    )
    blob = path.read_bytes()
    sources[str(path.relative_to(ROOT))] = hashlib.sha256(blob).hexdigest()
    data = json.loads(gzip.decompress(blob) if path.suffix == ".gz" else blob)
    direct = {
        key: values[2] for key, values in data["portfolios"].items() if values[2] > 0
    }
    return data, direct


def portfolio(event, sources):
    year = event.month[:4]
    directory = CACHE / event.cache
    active = defaultdict(list)
    with archive(
        f"ENTREGA/DADOS/HIST/fi_entrega_documento_{year}.zip", directory, sources
    ) as source:
        for row in records(source, f"fi_entrega_documento_{event.month}.csv", b";CDA;"):
            if (
                row["Tipo_Documento"] == "CDA"
                and row["Ativo"] == "S"
                and row["Data_Fim_Competencia"] == event.snapshot
                and not row.get("ID_Subclasse")
            ):
                key = id_of(row, "CNPJ_Fundo_Classe", "CNPJ_Fundo")
                active[key].append((row["ID_Documento"], row["Data_Hora_Entrega"][:10]))
    allowed = {
        key: filings[0]
        for key, filings in active.items()
        if key and len(filings) == 1 and "2000-01-01" <= filings[0][1] <= event.cutoff
    }

    def member(block):
        suffix = year if event.folder == "americanas" else event.month
        return f"cda_fi_{block}_{suffix}.csv"

    def visible(source, block, *filters):
        for row in records(source, member(block), event.snapshot.encode(), *filters):
            if (
                row["DT_COMPTC"] == event.snapshot
                and (row.get("DT_CONFID_APLIC") or "") <= event.cutoff
            ):
                yield id_of(row, "CNPJ_FUNDO_CLASSE", "CNPJ_FUNDO"), row

    navs = defaultdict(set)
    with archive(f"CDA/DADOS/{event.cda}", directory, sources) as source:
        for key, row in visible(source, "PL"):
            if key in allowed:
                navs[key].add((row["DENOM_SOCIAL"], positive(row["VL_PATRIM_LIQ"])))
        funds = {}
        for key, values in navs.items():
            if len(values) == 1:
                ((name, nav),) = values
                if nav:
                    funds[key] = Fund(name, nav, *allowed[key])
        owners = defaultdict(lambda: defaultdict(float))
        gross = defaultdict(float)
        for owner, row in visible(source, "BLC_2"):
            if owner not in funds:
                continue
            amount = positive(row["VL_MERC_POS_FINAL"])
            gross[owner] += amount
            target = id_of(row, "CNPJ_FUNDO_CLASSE_COTA", "CNPJ_FUNDO_COTA")
            if target and target != owner and not row.get("ID_SUBCLASSE") and amount:
                owners[target][owner] += amount
        stock = {
            owner
            for owner, row in visible(source, "BLC_4", f";{event.ticker};".encode())
            if owner in funds
            and row["CD_ATIVO"] == event.ticker
            and positive(row["VL_MERC_POS_FINAL"])
        }
    gross_above_nav = {
        owner for owner, amount in gross.items() if amount > funds[owner].nav + 0.01
    }
    return funds, owners, gross_above_nav, stock


def trace(direct, inferred, owners, funds, gross_above_nav):
    """Walk backwards from creditors through unique CNPJ chains."""
    results = defaultdict(list)
    frontier = []
    for key, exposure in sorted(direct.items()):
        route = Route((key,), exposure, key in inferred, exposure > 1)
        results[key].append(route)
        frontier.append(route)
    for _ in range(MAX_HOPS):
        next_level = []
        for route in frontier:
            for owner, amount in sorted(owners.get(route.chain[0], {}).items()):
                if owner in route.chain:
                    continue
                next_route = Route(
                    (owner, *route.chain),
                    amount / funds[owner].nav * route.exposure,
                    route.inferred,
                    route.gross_above_nav or owner in gross_above_nav,
                )
                results[owner].append(next_route)
                next_level.append(next_route)
        frontier = next_level
    return results


def realized(event, eligible, sources):
    month = event.start[:7].replace("-", "")
    points = defaultdict(lambda: defaultdict(set))
    with archive(
        f"INF_DIARIO/DADOS/inf_diario_fi_{month}.zip", CACHE / event.cache, sources
    ) as source:
        for row in records(source, f"inf_diario_fi_{month}.csv"):
            day = row["DT_COMPTC"]
            if day not in (event.start, event.end) or row.get("ID_SUBCLASSE"):
                continue
            key = id_of(row, "CNPJ_FUNDO_CLASSE", "CNPJ_FUNDO")
            price = positive(row["VL_QUOTA"])
            if key in eligible and price:
                points[key][day].add(price)
    return {
        key: (next(iter(days[event.end])) / next(iter(days[event.start])) - 1) * 100
        for key, days in points.items()
        if len(days[event.start]) == len(days[event.end]) == 1
    }


def candidates(routes, stock):
    shortlist = []
    for key, paths in routes.items():
        if key in stock:
            continue
        baseline = 10_000 * sum(
            route.exposure for route in paths if len(route.chain) <= 2
        )
        extra_paths = [route for route in paths if len(route.chain) > 2]
        extra = 10_000 * sum(route.exposure for route in extra_paths)
        firm = 10_000 * sum(
            route.exposure
            for route in extra_paths
            if not route.inferred and not route.gross_above_nav
        )
        if extra > 0:
            shortlist.append((key, baseline, extra, firm, extra_paths))
    return sorted(shortlist, key=lambda row: (-row[3], -row[2], row[0]))


def run(event, sources):
    base, direct = anchors(event, sources)
    funds, owners, gross, stock = portfolio(event, sources)
    routes = trace(direct, set(base.get("inferred", [])), owners, funds, gross)
    shortlisted = candidates(routes, stock)
    returns = realized(event, set(routes), sources)
    counts = {
        "new_funds": sum(not b for _, b, *_ in shortlisted),
        "funds_with_extra": len(shortlisted),
        "thresholds": {},
    }
    for limit in MATERIAL_BPS:
        ids = [key for key, _, _, firm, _ in shortlisted if firm >= limit]
        observed = [returns[key] for key in ids if key in returns]
        counts["thresholds"][limit] = {
            "funds": len(ids),
            "new": sum(not b and firm >= limit for _, b, _, firm, _ in shortlisted),
            "with_returns": len(observed),
            "loss_over_1pct": sum(value < -1 for value in observed),
            "median_return_pct": round(median(observed), 4) if observed else None,
        }
    cases = []
    chains = []
    for key, baseline, extra, firm, paths in shortlisted:
        fund = funds[key]
        cases.append(
            [
                event.folder,
                key,
                fund.name,
                round(baseline, 6),
                round(extra, 6),
                round(firm, 6),
                len(paths),
                min(len(r.chain) - 1 for r in paths),
                returns.get(key),
                fund.document,
                fund.delivered,
            ]
        )
        for route in sorted(paths, key=lambda r: (-r.exposure, r.chain)):
            end = base["portfolios"][route.chain[-1]]
            chains.append(
                [
                    event.folder,
                    key,
                    " → ".join(route.chain),
                    " → ".join(
                        funds[k].name if k in funds and k != route.chain[-1] else end[0]
                        for k in route.chain
                    ),
                    " | ".join(funds[k].document for k in route.chain[:-1]),
                    " | ".join(funds[k].delivered for k in route.chain[:-1]),
                    " | ".join(
                        f"{owners[target][owner]:.2f}"
                        for owner, target in zip(
                            route.chain[:-1], route.chain[1:], strict=True
                        )
                    ),
                    " | ".join(f"{funds[k].nav:.2f}" for k in route.chain[:-1]),
                    round(end[2] * 10_000, 6),
                    " | ".join(sorted({row[0] for row in end[6] if row[3]})),
                    round(route.exposure * 10_000, 6),
                    route.inferred,
                    route.gross_above_nav,
                ]
            )
    return counts, cases, chains


def write_csv(file, fields, rows):
    with file.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(fields.split())
        writer.writerows(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--event", choices=[e.folder for e in EVENTS])
    parser.add_argument("--out", type=Path, default=CACHE / "discovery" / "results")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    sources = {}
    summary = {}
    cases = []
    chains = []
    for event in EVENTS:
        if args.event and args.event != event.folder:
            continue
        summary[event.folder], event_cases, event_chains = run(event, sources)
        cases.extend(event_cases)
        chains.extend(event_chains)
    write_csv(
        args.out / "casos.csv",
        "evento cnpj fundo base_ate_uma_camada_pb adicional_pb adicional_filtrado_pb caminhos menor_profundidade_adicional retorno_observado_pct documento_cda entrega",
        cases,
    )
    write_csv(
        args.out / "caminhos.csv",
        "evento cnpj cadeia_cnpjs cadeia_fundos documentos_cda entregas_cda posicoes_cotas_brl pl_cotistas_brl exposicao_terminal_pb titulos contrib_pb inferido cotas_acima_pl",
        chains,
    )
    (args.out / "resultado.json").write_text(
        json.dumps({"events": summary, "sha256": sources}, ensure_ascii=False, indent=2)
        + "\n"
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
