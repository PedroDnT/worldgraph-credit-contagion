"""Freeze the public pre-event evidence and hold out September outcomes."""

import csv
import hashlib
import json
import re
import subprocess
import zipfile
from collections import defaultdict
from pathlib import Path

folder = Path(__file__).resolve().parent
cache = folder.parents[1] / "test-results" / "agro"
cache.mkdir(parents=True, exist_ok=True)
cut = "2024-09-17"
sources = {}


def download(url, name):
    path = cache / name
    if not path.exists():
        subprocess.run(["curl", "-fsSL", "--retry", "2", url, "-o", path], check=True)
    sources[url] = hashlib.sha256(path.read_bytes()).hexdigest()
    return path


def archive(path):
    return zipfile.ZipFile(
        download("https://dados.cvm.gov.br/dados/" + path, path.split("/")[-1])
    )


def rows(z, suffix, needle=b""):
    filename = next(n for n in z.namelist() if n.endswith(suffix + ".csv"))
    with z.open(filename) as stream:
        header = next(stream).decode("latin1").strip().split(";")
        for line in stream:
            if needle in line:
                yield dict(
                    zip(
                        header, next(csv.reader([line.decode("latin1")], delimiter=";"))
                    )
                )


def key(x):
    return re.sub(r"\D", "", x).zfill(14)


cra = archive("SECURIT/DOC/INF_MENSAL_CRA/DADOS/inf_mensal_cra_2024.zip")
term = b";2024-07-01;"
cert = "Codigo_Identificacao_Certificado"
issues = {
    r[cert]: r for r in rows(cra, "cra_geral_2024", term) if r["Data_Entrega"] <= cut
}
debtors = {
    r[cert]: r["CNPJ"]
    for r in rows(cra, "cra_cedente_devedor_2024", term)
    if r["Tipo"] == "Devedor"
    and r["CNPJ"] in ("21240146000184", "01236287000116")
    and float(r["Percentual"]) == 1
}
codes = {}
unique = []
for r in rows(cra, "cra_classe_2024", term):
    isin = r[cert]
    issuer = key(r["CNPJ_Emissora"])
    if issuer == "25005683000109" and r["Data_Vencimento"] == "2027-09-17":
        unique.append(isin)
    if isin in debtors and isin in issues:
        code = "CRA022009KI" if isin == "BRVERTCRA344" else r["Codigo_CETIP"]
        codes[code] = [
            issuer,
            issues[isin]["Numero_Emissao"],
            r["Numero_Serie"],
            debtors[isin],
            r["Codigo_ISIN"],
            issues[isin]["Data_Entrega"],
        ]
assert unique == ["BRVERTCRA344"]
assert set(codes) == {"CRA022009KI", "CRA0220033A", "CRA0220033B", "CRA022007VF"}
tri = archive("FII/DOC/INF_TRIMESTRAL/DADOS/inf_trimestral_fii_2024.zip")
mon = archive("FII/DOC/INF_MENSAL/DADOS/inf_mensal_fii_2024.zip")


def reports(z, suffix, date):
    return {
        key(r["CNPJ_Fundo_Classe"]): r
        for r in rows(z, suffix, date)
        if r["Data_Entrega"] <= cut
    }


quarter = reports(tri, "fii_geral_2024", b";2024-06-30;")
month = reports(mon, "fii_geral_2024", b";2024-06-01;")
names = {}
pl = {}
dates = {}
bonds = defaultdict(list)
for r in rows(tri, "fii_ativo_2024", b";2024-06-30;"):
    k = key(r["CNPJ_Fundo_Classe"])
    if k not in quarter or r["Versao"] != quarter[k]["Versao"] or k not in month:
        continue
    for code, match in codes.items():
        if (
            code in r["Emissor"]
            and [key(r["CNPJ_Emissor"]), r["Emissao"], r["Serie"]] == match[:3]
            and float(r["Valor"]) > 0
        ):
            bonds[k].append([code, float(r["Valor"]), "", True])
            names[k] = quarter[k]["Nome_Fundo_Classe"]
            dates[k] = [quarter[k]["Data_Entrega"], month[k]["Data_Entrega"]]
fiagros = sorted(bonds)
for r in rows(mon, "fii_complemento_2024", b";2024-06-01;"):
    k = key(r["CNPJ_Fundo_Classe"])
    if k in bonds and month[k]["Versao"] == r["Versao"]:
        pl[k] = float(r["Patrimonio_Liquido"])
delivery = defaultdict(list)
for r in rows(
    archive("FI/DOC/ENTREGA/DADOS/HIST/fi_entrega_documento_2024.zip"),
    "documento_202408",
    b";CDA;",
):
    if r["Ativo"] == "S" and r["Data_Fim_Competencia"] == "2024-08-31":
        delivery[key(r["CNPJ_Fundo_Classe"])].append(r["Data_Hora_Entrega"][:10])
cda = archive("FI/DOC/CDA/DADOS/cda_fi_202408.zip")


def holdings(block, needle=b""):
    for r in rows(cda, block + "_202408", needle):
        k = key(r["CNPJ_FUNDO_CLASSE"])
        if (
            r["DT_COMPTC"] != "2024-08-31"
            or len(delivery[k]) != 1
            or delivery[k][0] > cut
        ):
            continue
        if block == "PL":
            if float(r["VL_PATRIM_LIQ"] or 0) > 0:
                names[k] = r["DENOM_SOCIAL"]
                pl[k] = float(r["VL_PATRIM_LIQ"])
                dates[k] = delivery[k]
        elif (
            k in pl
            and r["DT_CONFID_APLIC"] <= cut
            and float(r["VL_MERC_POS_FINAL"] or 0) > 0
        ):
            yield k, r, float(r["VL_MERC_POS_FINAL"])


list(holdings("PL"))
stock = {k for k, r, v in holdings("BLC_4", b";AGXY3;") if r["CD_ATIVO"] == "AGXY3"}
api = "https://zcjbtpxuhdekpwcxmepn.supabase.co/functions/v1/silo-api/v2/funds/debentures?holding=25005683000109&from=2024-08-01&to=2024-08-31&limit=1000"
sample = json.loads(download(api, "silo.json").read_bytes())["data"]
inferred = []
for k, r, v in holdings("BLC_6", b";CRA;"):
    if (
        key(r["CPF_CNPJ_EMISSOR"]) == "25005683000109"
        and r["DT_VENC"] == "2027-09-17"
        and r["CD_INDEXADOR_POSFX"] == "DI1"
    ):
        assert any(
            x["cnpj"] == k
            and x["maturity"] == r["DT_VENC"]
            and x["vl_merc_pos_final"] == v
            and x["tp_ativo"] == "CRA"
            for x in sample
        )
        inferred.append(k)
        bonds[k].append(["CRA022009KI", v, r["DT_CONFID_APLIC"], True])
weights = {k: sum(a[1] for a in items) / pl[k] for k, items in bonds.items()}
out = defaultdict(list)
adjacent = []
for k, r, v in holdings("BLC_2"):
    t = key(r["CNPJ_FUNDO_CLASSE_COTA"])
    if t == "52286115000198":
        adjacent.append([k, names[k], v, pl[k], dates[k][0]])
    if t in weights and k != t:
        out[k].append([t, v])
p = {
    k: [
        names[k],
        pl[k],
        weights.get(k, 0),
        sum(weights[t] * v for t, v in out[k]) / pl[k],
        int(k in stock),
        dates[k],
        bonds[k],
        out[k],
    ]
    for k in sorted(set(weights) | set(out))
}
q = defaultdict(dict)
for r in rows(
    archive("FI/DOC/INF_DIARIO/DADOS/inf_diario_fi_202409.zip"),
    "fi_202409",
    b";2024-09-",
):
    k = key(r["CNPJ_FUNDO_CLASSE"])
    d = r["DT_COMPTC"][-2:]
    if k in p and d in ("17", "18", "25", "30") and float(r["VL_QUOTA"] or 0) > 0:
        assert d not in q[k] and not r["ID_SUBCLASSE"]
        q[k][d] = float(r["VL_QUOTA"])
monthly = {
    key(r["CNPJ_Fundo_Classe"]): 100
    * float(r["Percentual_Rentabilidade_Patrimonial_Mes"])
    for r in rows(mon, "fii_complemento_2024", b";2024-09-01;")
    if key(r["CNPJ_Fundo_Classe"]) in fiagros
}
result = {
    "portfolios": p,
    "quotes": q,
    "monthly": monthly,
    "codes": codes,
    "adjacent": adjacent,
    "inferred": inferred,
    "sources": sources,
}
(folder / "inputs.json").write_text(
    json.dumps(result, ensure_ascii=False, indent=2) + "\n"
)
print(len(p), len(q), fiagros, monthly, inferred, len(adjacent))
