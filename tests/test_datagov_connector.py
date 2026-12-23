"""
Unit tests for DataGovConnector parsing, date handling, deduplication, and API fallback.
"""

from datetime import date
from unittest.mock import MagicMock, patch
from backend.services.connectors.datagov import DataGovConnector


def test_commodity_and_market_matching():
    assert DataGovConnector.is_jeera_commodity("Cummin Seed(Jeera)") is True
    assert DataGovConnector.is_jeera_commodity("Cumin Seed") is True
    assert DataGovConnector.is_jeera_commodity("Jeera") is True
    assert DataGovConnector.is_jeera_commodity("Onion") is False

    assert DataGovConnector.map_market_id("Unjha") == "unjha"
    assert DataGovConnector.map_market_id("Unjha APMC") == "unjha"
    assert DataGovConnector.map_market_id("Merta City") == "merta_city"
    assert DataGovConnector.map_market_id("Merta") == "merta_city"
    assert DataGovConnector.map_market_id("Ahmedabad") is None


def test_parse_arrival_date_formats():
    assert DataGovConnector.parse_arrival_date("23/12/2026") == date(2026, 12, 23)
    assert DataGovConnector.parse_arrival_date("2026-12-23") == date(2026, 12, 23)
    assert DataGovConnector.parse_arrival_date("05-11-2026") == date(2026, 11, 5)
    assert DataGovConnector.parse_arrival_date("") is None


def test_parse_api_records_filters_and_deduplicates_faq():
    raw = [
        # Non-target commodity should be dropped
        {
            "state": "Gujarat",
            "market": "Unjha",
            "commodity": "Onion",
            "arrival_date": "23/12/2026",
            "min_price": "1000",
            "max_price": "1500",
            "modal_price": "1200",
            "grade": "FAQ",
        },
        # Non-target mandi should be dropped
        {
            "state": "Gujarat",
            "market": "Surat",
            "commodity": "Cummin Seed(Jeera)",
            "arrival_date": "23/12/2026",
            "min_price": "26000",
            "max_price": "28000",
            "modal_price": "27000",
            "grade": "FAQ",
        },
        # Multiple Unjha rows on same date — FAQ should take precedence over Non-FAQ
        {
            "state": "Gujarat",
            "market": "Unjha",
            "commodity": "Cummin Seed(Jeera)",
            "arrival_date": "23/12/2026",
            "min_price": "26400",
            "max_price": "28200",
            "modal_price": "27300",
            "grade": "FAQ",
        },
        {
            "state": "Gujarat",
            "market": "Unjha",
            "commodity": "Cummin Seed(Jeera)",
            "arrival_date": "23/12/2026",
            "min_price": "20000",
            "max_price": "21000",
            "modal_price": "20500",
            "grade": "Non-FAQ",
        },
        # Merta City with inverted min/max should be swapped safely
        {
            "state": "Rajasthan",
            "market": "Merta City APMC",
            "commodity": "Jeera",
            "arrival_date": "22/12/2026",
            "min_price": "27500",
            "max_price": "26000",
            "modal_price": "26800",
            "grade": "Local",
        },
    ]

    parsed = DataGovConnector.parse_api_records(raw)
    assert len(parsed) == 2

    merta = next(r for r in parsed if r["market_id"] == "merta_city")
    assert merta["trade_date"] == "2026-12-22"
    assert merta["min_price"] == 26000.0
    assert merta["max_price"] == 27500.0
    assert merta["modal_price"] == 26800.0

    unjha = next(r for r in parsed if r["market_id"] == "unjha")
    assert unjha["trade_date"] == "2026-12-23"
    assert unjha["modal_price"] == 27300.0
    assert unjha["min_price"] <= unjha["modal_price"] <= unjha["max_price"]


def test_sync_skips_cleanly_without_api_key(monkeypatch):
    monkeypatch.delenv("DATAGOV_API_KEY", raising=False)
    conn = DataGovConnector()
    with patch.object(DataGovConnector, "_resolve_api_key", return_value=""):
        res = conn.sync()
    assert res["status"] == "SKIPPED"
    assert res["records_inserted"] == 0


def test_fetch_state_records_uses_commodity_filter():
    conn = DataGovConnector()
    mock_resp = MagicMock()
    mock_resp.json.return_value = {
        "records": [
            {
                "state": "Gujarat",
                "market": "Unjha",
                "commodity": "Cummin Seed(Jeera)",
                "arrival_date": "23/12/2026",
                "min_price": "26500",
                "max_price": "28000",
                "modal_price": "27200",
                "grade": "FAQ",
            }
        ]
    }
    with patch.object(conn, "fetch_with_retry", return_value=mock_resp):
        recs = conn._fetch_state_records("Gujarat", "test-key")
    assert len(recs) == 3  # One response per commodity query variant
    assert recs[0]["market"] == "Unjha"


def test_fetch_state_records_ignores_castor_seed_and_falls_back():
    conn = DataGovConnector()
    castor_resp = MagicMock()
    castor_resp.json.return_value = {
        "records": [{"state": "Gujarat", "market": "Dhoraji APMC", "commodity": "Castor Seed", "arrival_date": "23/12/2026"}]
    }
    jeera_resp = MagicMock()
    jeera_resp.json.return_value = {
        "records": [{"state": "Gujarat", "market": "Unjha APMC", "commodity": "Cummin Seed(Jeera)", "arrival_date": "23/12/2026", "modal_price": 27200}]
    }
    # 3 commodity filter calls return Castor Seed, then state scan returns real Jeera row
    with patch.object(conn, "fetch_with_retry", side_effect=[castor_resp, castor_resp, castor_resp, jeera_resp]):
        recs = conn._fetch_state_records("Gujarat", "test-key")
    assert len(recs) == 1
    assert recs[0]["commodity"] == "Cummin Seed(Jeera)"
