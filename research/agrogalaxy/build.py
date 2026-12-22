"""Use the shared frozen engine. Keep FIAGRO monthly outcomes out of daily rankings."""

import csv
import json
import subprocess
from pathlib import Path

folder = Path(__file__).resolve().parent
data = json.loads((folder / "inputs.json").read_text())
p = data["portfolios"]
q = data["quotes"]
cap = data["inferred"]
assert cap == ["55142314000110"]
assert set(q) == set(p) - set(data["monthly"])
assert all(set(x) == {"17", "18", "25", "30"} for x in q.values())
assert all(max(x[5]) <= "2024-09-17" and not x[4] for x in p.values())


def save(name, header, rows):
    with (folder / (name + ".csv")).open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(header.split())
        w.writerows(rows)


def test(rows):
    eligible = [r for r in rows if r[7] is not None]
    worst = {r[0] for r in sorted(eligible, key=lambda r: (r[7], r[0]))[:5]}
    metrics = []
    for i in (5, 2, 4):
        ordered = sorted(rows, key=lambda r: (-r[i], r[0]))
        top = ordered[:5]
        boundary = top[-1][i]
        tied = [r for r in rows if r[i] == boundary]
        slots = sum(r[i] == boundary for r in top)
        assert all(r[7] is not None for r in top)

        def hits(r):
            return [
                r[7] is not None and r[7] < -1,
                r[0] in worst,
                r[7] is not None and r[7] < 0,
            ]

        results = []
        for j in range(3):
            fixed = sum(hits(r)[j] for r in top if r[i] > boundary)
            possible = sum(hits(r)[j] for r in tied)
            results.append(
                [
                    sum(hits(r)[j] for r in top),
                    fixed + max(0, slots - len(tied) + possible),
                    fixed + min(slots, possible),
                ]
            )
        metrics.append(
            {
                "results": results,
                "tied": len(tied),
                "slots": slots,
                "ids": [r[0] for r in top],
            }
        )
    return metrics


def simulate(portfolios, js):
    m = json.loads(
        subprocess.check_output(
            ["node", "-e", js, "agxy3"], input=json.dumps(portfolios).encode()
        )
    )["output"]
    assert set(m) == set(portfolios)
    rows = []
    graph = {}
    for k, (name, pl, direct, indirect, _, _, bonds, links) in portfolios.items():
        assert abs(sum(v for _, v, _, ok in bonds if ok) / pl - direct) < 1e-9
        assert abs(sum(v * portfolios[t][2] for t, v in links) / pl - indirect) < 1e-9
        a, b = m[k][-1]
        returns = (
            [100 * (q[k][day] / q[k]["17"] - 1) for day in ("18", "25", "30")]
            if k in q
            else [None] * 3
        )
        graph[k] = [name, pl, [x[:2] for x in bonds], links, returns[1]]
        if k in q:
            rows.append(
                [
                    k,
                    name,
                    direct * 100,
                    indirect * 100,
                    (direct + indirect) * 100,
                    (a - b) * 100,
                    *returns,
                ]
            )
    return sorted(rows, key=lambda r: -r[4]), graph


def build(js, previous):
    rows, graph = simulate(p, js)
    strict, _ = simulate(
        {
            k: x
            for k, x in p.items()
            if k not in cap and not any(t in cap for t, v in x[7])
        },
        js,
    )
    save(
        "fundos",
        "cnpj nome direta_pct indireta_pct total_pct impacto_pontos retorno_18_pct retorno_25_pct retorno_30_pct",
        rows,
    )
    save(
        "posicoes",
        "cnpj pl_brl data_base entrega tipo ativo valor_brl inferido",
        (
            [
                k,
                x[1],
                "2024-06-30" if k in data["monthly"] else "2024-08-31",
                x[5][0],
                kind,
                t,
                v,
                int(k in cap or t in cap),
            ]
            for k, x in p.items()
            for kind, items in [("CRA", x[6]), ("cota", x[7])]
            for t, v, *_ in items
        ),
    )
    case = {
        "funds": rows,
        "graph": graph,
        "metrics": [],
        "monthly": data["monthly"],
        "adjacent": data["adjacent"],
        "inferred": cap,
    }
    studies = [*previous, case]
    for study in studies:
        study["five"] = test(study["funds"])
    case["strict"] = test(strict)
    save(
        "comparacao",
        "crise metodo perdas_1 min_1 max_1 piores min_piores max_piores negativos min_neg max_neg empatados vagas cnpjs",
        (
            [
                name,
                method,
                *[v for metric in row["results"] for v in metric],
                row["tied"],
                row["slots"],
                " ".join(row["ids"]),
            ]
            for name, study in zip(
                ["Americanas", "Light", "AgroGalaxy", "AgroGalaxy_sem_inferencia"],
                [*studies, {"five": case["strict"]}],
            )
            for method, row in zip(["Motor", "Direta", "Grafo"], study["five"])
        ),
    )
    print(
        "N, negativas, perdas >1%, sem inferencia",
        len(rows),
        sum(r[7] < 0 for r in rows),
        sum(r[7] < -1 for r in rows),
        len(strict),
    )

    assert len(rows) == 20 and len(strict) == 13 and len(case["monthly"]) == 3
    assert sum(r[7] < 0 for r in rows) == 12 and sum(r[7] < -1 for r in rows) == 6
    assert [r["results"][1][0] for r in case["five"]] == [1, 2, 2]
    assert case["five"][1]["results"][1] == [2, 1, 5]
    assert case["strict"][0]["tied"] == 13 and case["strict"][2]["results"][1][0] == 3
    assert len(data["adjacent"]) == 4
    return studies
