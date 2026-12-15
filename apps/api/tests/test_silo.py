from datetime import date

import httpx
import pytest

from app.silo.client import Result, Silo
from app.silo.graph_builder import assemble, build_graph, search_entities

cutoff = date(2023, 12, 31)


@pytest.mark.parametrize("status", [401, 402, 403, 429, 502])
async def test_restricted_is_safe(status):
    calls = []

    def respond(request):
        calls.append(request)
        return httpx.Response(
            status, json={"error": {"message": "do not forward"}}, headers={"Retry-After": "30"}
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
        silo = Silo(http)
        result = await silo.get("search/any", {})
        assert result.status == status and result.partial and not result.rows
        assert "do not forward" not in str(result)
        if status == 429:
            assert (await silo.get("macro/series", {})).retry_after > 0 and len(calls) == 1


async def test_bearer_cache_and_partial():
    headers = []

    def respond(request):
        headers.append(request.headers.get("Authorization"))
        return httpx.Response(
            200, json={"data": [{"id": 1}], "meta": {"partial": True, "as_of": "2023-01-01"}}
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
        silo = Silo(http, "fixture")
        for key in ["", "override", "override"]:
            r = await silo.get("search/any", {}, key)
            assert r.partial and r.meta()["row_count"] == 1
        assert headers == ["Bearer fixture", "Bearer override"]
        assert (await silo.get("unrecognized", {})).status == 404
        assert "override" not in str(silo.cache)


@pytest.mark.parametrize("body", [{}, {"data": []}, {"data": None}, ["malformed"]])
async def test_fallback(body):
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda _: httpx.Response(200, json=body))
    ) as http:
        graph = await build_graph(Silo(http), 2023, None, "", "LIGT3", "43616756000172")
        assert graph["source"] == "catalog" and len(graph["nodes_json"]) == 44
        assert graph["silo_provenance"]["partial"]


def test_real_operations_and_no_future_data():
    rate = {"series": "SELIC_META", "reference_date": "2023-12-28", "value": 11.75}
    row = {
        "period": "2023-12-01",
        "issuer_id": "100",
        "issuer_tickers": ["LIGT3"],
        "titulo_cetip": "AB12",
        "vl_merc_pos_final": "7200000",
    }
    graph = assemble(
        {
            "macro/series": Result(
                [
                    rate,
                    {**rate, "value": 45, "reference_date": "2024-01-01"},
                    {**rate, "value": 41, "available_date": "2024-01-05"},
                ]
            ),
            "funds/debentures": Result([{**row, "cnpj": "1"}, {**row, "cnpj": "2"}]),
            "events/judicial-recovery": Result(
                [
                    {
                        "cnpj": "100",
                        "delivery_date": "2023-09-05",
                        "cadastro_status": "EM RECUPERAÇÃO JUDICIAL",
                        "cadastro_status_since": "2023-05-01",
                    }
                ]
            ),
            "fidc/sacados": Result(
                [{"cnpj": "3", "period": "2023-12-01", "seq": 1, "valor": "6540000"}]
            ),
            "fidc/cedentes": Result(
                [{"cnpj": "3", "period": "2023-12-01", "cedente_id": "4", "share_pct": 42}]
            ),
        },
        cutoff,
    )
    assert graph["selic_rate"] == 11.75 and graph["source"] == "silo_v2"
    assert graph["silo_provenance"]["matched_rj"] == 1
    edges = [e for e in graph["edges_json"] if e["origin"] != "catalog"]
    assert len(edges) == 5 and edges[0]["amount"] == 7.2
    assert any(e["type"] == "co_holds_illiquid" for e in edges)
    assert any(n["id"] == "ligt3" and n["realized"] for n in graph["nodes_json"])


def test_screens_and_identity():
    graph = assemble(
        {
            "screens/forced-sellers": Result(
                [
                    {
                        "instrument_id": "X",
                        "holdings_period": "2023-12-01",
                        "holders": [
                            {"class_cnpj": "1", "market_value_brl": 2000000},
                            {"class_cnpj": "2"},
                        ],
                    }
                ]
            ),
            "screens/mark-dispersion": Result(
                [
                    {
                        "instrument_id": "X",
                        "holdings_period": "2023-12-01",
                        "peer_range_bps_of_median": "350",
                    }
                ]
            ),
            "screens/delinquency-drivers": Result(
                [{"cnpj": "3", "fund_name": "Fund", "rate_end": 33, "window_to": "2023-12-01"}]
            ),
            "events/rj-cases": Result([{"process_number": "123", "publication_date": "2023-02-01"}]),
        },
        cutoff,
    )
    assert graph["silo_provenance"]["matched_rj"] == 0
    assert graph["edges_json"][-1]["weight"] == pytest.approx(0.235)
    assert next(n for n in graph["nodes_json"] if n["id"] == "vehicle:3")["z"] == 0.48
    assert (
        search_entities([{"id": "42", "asset_class": "fidc", "name": "Example"}])[0]["type"] == "vehicle"
    )
