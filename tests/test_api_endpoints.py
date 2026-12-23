"""
FastAPI Endpoints Integration Tests for JeeraQuant AI.
"""

import pytest
from fastapi.testclient import TestClient
from backend.main import app


@pytest.fixture
def client():
    return TestClient(app)


def test_health_endpoint(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "healthy"
    assert "hardware" in data
    assert data["database"]["status"] == "connected"


def test_markets_endpoint(client):
    res = client.get("/api/markets")
    assert res.status_code == 200
    markets = res.json()
    assert len(markets) >= 6
    benchmark = next((m for m in markets if m["is_primary_benchmark"]), None)
    assert benchmark is not None
    assert benchmark["market_id"] == "unjha"


def test_latest_price_endpoint(client):
    res = client.get("/api/prices/latest?market_id=unjha")
    assert res.status_code == 200
    data = res.json()
    assert data["market_id"] == "unjha"
    assert data["modal_price"] > 10000.0


def test_latest_forecast_endpoint(client):
    res = client.get("/api/forecasts/latest?market_id=unjha")
    assert res.status_code == 200
    data = res.json()
    assert data["target_market"] == "unjha"
    assert "90" in data["horizons"]
    assert "1" in data["horizons"]
    assert "tomorrow" in data
    assert data["tomorrow"]["horizon_days"] == 1
    assert data["tomorrow"]["predicted_price"] > 0
    assert len(data["daily_trajectory"]) == 90


def test_historical_prices_all_data(client):
    # Without limit, should return all data (> 2000 records)
    res = client.get("/api/prices/historical?market_id=unjha")
    assert res.status_code == 200
    all_data = res.json()
    assert len(all_data) > 2000
    # Latest date should be up to current period
    assert all_data[-1]["trade_date"] >= "2026-11-01"

    # With limit, should return the most recent records chronologically
    res_limited = client.get("/api/prices/historical?market_id=unjha&limit=100")
    assert res_limited.status_code == 200
    limited_data = res_limited.json()
    assert len(limited_data) == 100
    assert limited_data[-1]["trade_date"] == all_data[-1]["trade_date"]


def test_scenario_simulation_endpoint(client):
    payload = {
        "target_market": "unjha",
        "rainfall_pct_delta": -20.0,
        "arrival_pct_delta": -15.0,
        "export_demand_pct_delta": 25.0
    }
    res = client.post("/api/forecasts/scenario", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert "scenarios" in data


def test_data_datasets_and_quality(client):
    dsets = client.get("/api/data/datasets")
    assert dsets.status_code == 200
    assert len(dsets.json()) >= 5

    qr = client.get("/api/data/quality")
    assert qr.status_code == 200
    assert qr.json()["overall_quality_status"] in ["EXCELLENT", "GOOD", "NEEDS_ATTENTION"]
