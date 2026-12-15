"""Rebuild Americanas or Light holdings from public CVM archives and compare SILO samples."""

import csv
import gzip
import hashlib
import io
import json
import re
import subprocess
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

light = "--light" in sys.argv
folder = Path(__file__).resolve().parents[1] / ("light" if light else "americanas")
month_id = "202303" if light else "202212"
date = "2023-03-31" if light else "2022-12-31"
issuers = (
    ("03378521000175", "60444437000146", "01917818000136")
    if light
    else ("00776574000156", "33014556000196", "00776574000660")
)


def fetch(url):
    return subprocess.check_output(["curl", "-fsSL", "--retry", "2", url])


def cvm(path):
    cache = Path("test-results/light") / Path(path).name
    data = (
        cache.read_bytes()
        if light and cache.is_file()
        else fetch("https://dados.cvm.gov.br/dados/FI/DOC/" + path)
    )
    print(
        path, len(data), hashlib.sha256(data).hexdigest(), file=sys.stderr, flush=True
    )
    return zipfile.ZipFile(io.BytesIO(data))


def cnpj(x):
    return re.sub(r"\D", "", x).zfill(14)


def rows(z, file, needle):
    with z.open(file) as f:
        fields = next(f).decode("latin1").strip().split(";")
        for line in f:
            if needle in line:
                yield dict(
                    zip(
                        fields, next(csv.reader([line.decode("latin1")], delimiter=";"))
                    )
                )


def deliveries():
    z = cvm(f"ENTREGA/DADOS/HIST/fi_entrega_documento_{date[:4]}.zip")
    d = defaultdict(list)
    for r in rows(z, f"fi_entrega_documento_{month_id}.csv", b";CDA;"):
        if r["Data_Fim_Competencia"] == date:
            d[cnpj(r["CNPJ_Fundo_Classe"])].append(
                (r["Data_Hora_Entrega"][:10], r["Ativo"], r["ID_Documento"])
            )
    return d


cutoff = "2023-04-10" if light else "2023-01-10"


def portfolio():
    delivery = deliveries()
    z = cvm(
        "CDA/DADOS/cda_fi_202303.zip" if light else "CDA/DADOS/HIST/cda_fi_2022.zip"
    )

    def month(key):
        return rows(
            z, f"cda_fi_{key}_{month_id if light else 2022}.csv", f";{date};".encode()
        )

    nav = {}
    names = {}
    for r in month("PL"):
        key = cnpj(r["CNPJ_FUNDO"])
        nav[key] = float(r["VL_PATRIM_LIQ"] or 0)
        names[key] = r["DENOM_SOCIAL"]

    def eligible(key):
        active = [d for d in delivery.get(key, []) if d[1] == "S"]
        return len(active) == 1 and active[0][0] <= cutoff

    def allowed(r):
        return eligible(cnpj(r["CNPJ_FUNDO"])) and r["DT_CONFID_APLIC"] <= cutoff

    bonds = defaultdict(list)
    ccbs = []
    stock = set()
    codes = {"LAMEA3", "LAMEA4", "LAMEA5", "LAMEA6", "LAMEA7", "LAMEA8", "BTOW15"}
    for block in (4, 6):
        for r in month("BLC_" + str(block)):
            key = cnpj(r["CNPJ_FUNDO"])
            value = float(r["VL_MERC_POS_FINAL"] or 0)
            if value <= 0:
                continue
            if block == 4:
                code = r["CD_ATIVO"]
                if code == ("LIGT3" if light else "AMER3") and allowed(r):
                    stock.add(key)
                is_bond = (
                    r["CD_ISIN"].startswith(("BRLIGHDB", "BRLGERDB", "BRLIGTDB"))
                    if light
                    else code in codes
                )
                if not is_bond or r["TP_APLIC"] != "Debêntures":
                    continue
            else:
                code = cnpj(r["CPF_CNPJ_EMISSOR"])
                if not light and code == "00776574000660" and r["TP_ATIVO"] == "CCB":
                    ccbs.append((key, value))
                if code not in issuers or r["TP_APLIC"] != "Debêntures":
                    continue
            bonds[key].append((code, value, r["DT_CONFID_APLIC"], allowed(r)))
    weights = {
        k: sum(a[1] for a in v if a[3]) / nav[k]
        for k, v in bonds.items()
        if nav.get(k, 0) > 0 and any(a[3] for a in v)
    }
    out = defaultdict(list)
    for r in month("BLC_2"):
        owner = cnpj(r["CNPJ_FUNDO"])
        target = cnpj(r["CNPJ_FUNDO_COTA"])
        if (
            target not in weights
            or nav.get(owner, 0) <= 0
            or not allowed(r)
            or owner == target
        ):
            continue
        amount = float(r["VL_MERC_POS_FINAL"] or 0)
        if amount > 0:
            out[owner].append((target, amount))
    print(
        "raw",
        len(bonds),
        sum(map(len, bonds.values())),
        len(weights),
        len(out),
        len(stock),
        file=sys.stderr,
        flush=True,
    )
    keys = set(bonds) | set(out)
    portfolios = {}
    for key in sorted(keys):
        if nav.get(key, 0) <= 0:
            continue
        direct = weights.get(key, 0)
        indirect = sum(v * weights[t] for t, v in out[key]) / nav[key]
        portfolios[key] = [
            names[key],
            nav[key],
            direct,
            indirect,
            int(key in stock),
            delivery.get(key, []),
            bonds.get(key, []),
            out[key],
        ]
    if light:
        return portfolios, ccbs
    # Retrospective inventory only. These totals never enter the model.
    samples = []
    mix = defaultdict(float)
    for block in range(1, 9):
        for r in month("BLC_" + str(block)):
            key = cnpj(r["CNPJ_FUNDO"])
            if (
                key not in portfolios
                or not (portfolios[key][2] or portfolios[key][3])
                or portfolios[key][4]
            ):
                continue
            value = float(r["VL_MERC_POS_FINAL"] or 0)
            kind = r["TP_APLIC"]
            mix[(key, block, kind)] += value
            if key in {"36875602000130", "09087708000104"}:
                instrument = (
                    r.get("CD_ATIVO")
                    or r.get("CD_ISIN")
                    or r.get("CNPJ_FUNDO_COTA")
                    or r.get("TP_ATIVO")
                )
                samples.append(
                    [
                        key,
                        block,
                        kind,
                        instrument,
                        r.get("DT_CONFID_APLIC"),
                        r["VL_MERC_POS_FINAL"],
                    ]
                )
    for filename, header, records in [
        (
            "composicao.csv",
            ["cnpj", "bloco", "tipo", "valor_bruto_informado_brl"],
            [[*k, round(v, 2)] for k, v in sorted(mix.items())],
        ),
        (
            "exemplo.csv",
            ["cnpj", "bloco", "tipo", "instrumento", "fim_sigilo", "valor_brl"],
            samples,
        ),
    ]:
        with (
            Path(__file__)
            .with_name(filename)
            .open("w", encoding="utf-8-sig", newline="") as f
        ):
            w = csv.writer(f, lineterminator="\n")
            w.writerow(header)
            w.writerows(records)
    return portfolios, ccbs


def prices(p):
    period = "202304" if light else "202301"
    days = (
        ("03", "10", "11", "18", "28")
        if light
        else ("02", "10", "11", "12", "13", "19", "31")
    )
    z = cvm(f"INF_DIARIO/DADOS/inf_diario_fi_{period}.zip")
    prices = defaultdict(dict)
    for r in rows(z, f"inf_diario_fi_{period}.csv", b";2023-"):
        k = cnpj(r["CNPJ_FUNDO"])
        if k in p and r["DT_COMPTC"][-2:] in days:
            prices[k][r["DT_COMPTC"][-2:]] = float(r["VL_QUOTA"] or 0)
    return prices


def silo():
    api = "https://zcjbtpxuhdekpwcxmepn.supabase.co/functions/v1/silo-api/v2/"
    docs = {}
    for issuer in issuers:
        r = json.loads(
            fetch(
                api
                + "funds/debentures?holding="
                + issuer
                + f"&from={date[:8]}01&to={date}&limit=10"
            )
        )
        docs[issuer] = [(x["cnpj"], x["vl_merc_pos_final"]) for x in r["data"]]
    return docs


p, ccbs = portfolio()
data = {"portfolios": p, "quotes": prices(p), "silo": silo(), "ccbs": ccbs}
blob = gzip.compress(
    json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode(),
    compresslevel=6,
    mtime=0,
)
print(len(blob), file=sys.stderr)
(folder / "inputs.json.gz").write_bytes(blob)
