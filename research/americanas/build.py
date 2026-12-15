"""Run from the repository root. No network or API credentials required."""

import csv
import gzip
import json
import os
import subprocess
from collections import Counter
from decimal import Decimal
from pathlib import Path
from statistics import correlation, median

root = Path(__file__).resolve().parents[2]
folder = Path(__file__).resolve().parent
data = json.loads(gzip.decompress((folder / "inputs.json.gz").read_bytes()))
p, q, s, ccbs = (data[k] for k in ("portfolios", "quotes", "silo", "ccbs"))
esbuild = os.environ.get("ESBUILD") or str(
    next(root.glob("node_modules/.pnpm/esbuild@*/node_modules/esbuild/bin/esbuild"))
)
js = subprocess.check_output(
    [
        esbuild,
        "research/americanas/model.ts",
        "--bundle",
        "--platform=node",
        "--alias:@worldgraph/engine=./packages/worldgraph-engine/src/index.ts",
    ],
    cwd=root,
)
run = json.loads(
    subprocess.check_output(["node", "-e", js], input=json.dumps(p).encode())
)
m = run["output"]
assert run["bank"][0][8] >= 0.85 and max(run["bank"][3]) < 0.85


def write(name, header, rows):
    with (folder / (name + ".csv")).open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(header.split())
        w.writerows(rows)


write(
    "btg",
    "passo catalogo sem_choque metade_exposicao sem_r28",
    [[i, *v] for i, v in enumerate(zip(*run["bank"]))],
)
cross = []
for issuer, items in s.items():
    actual = Counter(
        (k, round(v, 2)) for k, x in p.items() for c, v, _, _ in x[6] if c == issuer
    )
    actual.update((k, round(v, 2)) for k, v in ccbs if issuer == "00776574000660")
    for k, v in items:
        assert actual[k, round(v, 2)] > 0
        actual[k, round(v, 2)] -= 1
        cross.append(
            [issuer, k, v, "CCB" if issuer == "00776574000660" else "Debênture"]
        )
write("silo", "emissor fundo valor_conferido_brl tipo", cross)


def rank(a):
    c = Counter(a)
    m = {}
    total = 0
    for i in sorted(c):
        m[i] = total + (c[i] + 1) / 2
        total += c[i]
    return [m[i] for i in a]


def rho(a, b):
    return round(correlation(rank(a), rank(b)), 4) if len(set(a)) > 1 else None


def ret(k, day="19", start="11"):
    if q.get(k, {}).get(day, 0) > 0 and q[k].get(start, 0) > 0:
        return (q[k][day] / q[k][start] - 1) * 100


keys = [k for k, v in p.items() if v[2] + v[3] > 0 and not v[4]]


def delta(k):
    return m[k][-1][0] - m[k][-1][1]


def exposure(k):
    return p[k][2] + p[k][3]


def active(k):
    return next(a for a in p[k][5] if a[1] == "S")


for k in keys:
    assert active(k)[0] <= "2023-01-10"
    assert all(a[2] <= "2023-01-10" for a in p[k][6] if a[3])
    if not p[k][2]:
        assert not p[k][6] and delta(k) == 0
write(
    "posicoes",
    "fundo nome pl_brl entrega id_cda tipo ativo valor_brl fim_sigilo",
    (
        [k, v[0], v[1], active(k)[0], active(k)[2], kind, code, value, end]
        for k, v in p.items()
        if k in m
        for kind, code, value, end in [
            ("debenture", a, b, c) for a, b, c, ok in v[6] if ok
        ]
        + [("cota", a, b, "") for a, b in v[7]]
    ),
)
rows = []
for k in sorted(keys, key=exposure, reverse=True):
    v = p[k]
    rows.append(
        [
            k,
            v[0],
            v[2] * 100,
            v[3] * 100,
            exposure(k) * 100,
            delta(k) * 100,
            *[ret(k, t) for t in ("12", "19", "31")],
            m[k][-1][0] * 100,
            m[k][-1][1] * 100,
            v[1],
            *[q[k].get(t) for t in ("11", "12", "19", "31")],
        ]
    )
write(
    "fundos",
    "cnpj nome direta_pct indireta_pct total_pct impacto_pontos retorno_12_pct retorno_19_pct retorno_31_pct score_com score_sem pl_brl cota_11 cota_12 cota_19 cota_31",
    rows,
)
summary = []
for day, start in [("10", "02"), ("12", "11"), ("19", "11"), ("31", "11")]:
    for n in (50, 100, 200):
        for label, fn in [
            ("Bruto", lambda k: m[k][-1][0]),
            ("Motor", delta),
            ("Direta", lambda k: p[k][2]),
            ("Rede", exposure),
        ]:
            top = sorted(keys, key=fn, reverse=True)[:n]
            obs = [k for k in keys if ret(k, day, start) is not None]
            subset = [ret(k, day, start) for k in top if k in obs]
            summary.append(
                [
                    start,
                    day,
                    n,
                    label,
                    len(obs),
                    len(subset),
                    sum(v < -1 for v in subset),
                    median(subset),
                    rho([fn(k) for k in obs], [ret(k, day, start) for k in obs]),
                ]
            )
write(
    "comparacao",
    "inicio_jan fim_jan top metodo n_total n_top perdas_maiores_1 mediana_top_pct rho_total",
    summary,
)
print([x for x in summary if x[1] == "19" and x[2] == 100])
print(
    "N",
    len(rows),
    "SILO",
    len(cross),
    "cotistas",
    sum(not r[2] for r in rows),
    "PL maior que 100%",
    sum(sum(v for t, v in p[k][7]) > p[k][1] for k in keys),
)
assert len(rows) == 1123 and sum(r[7] is not None for r in rows) == 1119
assert sum(r[7] is not None and r[7] < -1 for r in rows) == 96
assert [x[6] for x in summary if x[1] == "19" and x[2] == 100] == [21, 65, 65, 80]
# Sensitivity to gross fund holdings above net assets, including small accounting mismatches.
restricted = [k for k in keys if sum(v for t, v in p[k][7]) <= p[k][1]]


def hits(sample, fn):
    ranked = sorted(sample, key=fn, reverse=True)[:100]
    assert all(ret(k) is not None for k in ranked)
    return sum(ret(k) < -1 for k in ranked)


assert (len(restricted), hits(restricted, delta), hits(restricted, exposure)) == (
    982,
    65,
    74,
)
assert all((p[k][2] or delta(k) == 0) for k in keys)
assert all(x[1] < 0.85 for k in keys for x in m[k])
assert len(cross) == 25
assert abs(p["36875602000130"][3] * 100 - 2.68526) < 0.0001
assert round(ret("36875602000130"), 2) == -2.15
# Sign convention verified only for these two portfolios, not for derivatives generally.
with (folder / "exemplo.csv").open(encoding="utf-8-sig") as f:
    example = list(csv.DictReader(f))
for key in ("09087708000104", "36875602000130"):
    assets = sum(
        Decimal(r["valor_brl"] or 0) * (-1 if r["tipo"] == "Valores a pagar" else 1)
        for r in example
        if r["cnpj"] == key
    )
    assert assets == Decimal(str(p[key][1])), (key, assets, p[key][1])
graph = {}
for k in m:
    name, pl, direct, indirect, _, _, bonds, holdings = p[k]
    debt = [[code, amount] for code, amount, _, ok in bonds if ok]
    assert abs(sum(a for _, a in debt) / pl - direct) < 1e-9
    assert abs(sum(a * p[t][2] for t, a in holdings) / pl - indirect) < 1e-9
    assert all(t in m for t, _ in holdings)
    graph[k] = [name, pl, debt, holdings, ret(k)]
payload = json.dumps(
    {
        "graph": graph,
        "funds": [r[:9] for r in rows],
        "metrics": summary,
        "bank": run["bank"],
    },
    ensure_ascii=False,
    separators=(",", ":"),
).replace("<", r"\u003c")
template = folder / "report.html"
if template.exists():
    (root / "apps/web/public/Americanas.html").write_text(
        template.read_text().replace("__DATA__", payload)
    )
