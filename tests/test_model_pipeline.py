"""
Model Pipeline & Forecaster Correctness Tests.
Verifies baselines, quantile ordering (P10 <= P50 <= P90), and backtest metric evaluations.
"""

import pytest
import numpy as np
import pandas as pd
from ml.baselines.baselines import BaselineForecaster
from ml.evaluation.metrics import calculate_metrics


def test_baseline_models_execution():
    dates = pd.date_range("2023-01-01", periods=100)
    prices = pd.Series(20000 + np.cumsum(np.random.normal(0, 100, 100)))

    # 1. Last price benchmark
    last_model = BaselineForecaster(method="last_price")
    pred_last = last_model.predict(origin_price=prices.iloc[-1], history_series=prices, horizon_days=90)
    assert pred_last == prices.iloc[-1]

    # 2. Moving average benchmark
    ma_model = BaselineForecaster(method="moving_average_30d")
    pred_ma = ma_model.predict(origin_price=prices.iloc[-1], history_series=prices, horizon_days=90)
    assert np.isclose(pred_ma, np.mean(prices.iloc[-30:]))


def test_quantile_envelope_ordering():
    from backend.services.forecast_service import forecast_service

    fc = forecast_service.get_latest_forecast("unjha")
    assert fc is not None
    assert "horizons" in fc

    for h, vals in fc["horizons"].items():
        p10 = vals["p10"]
        p50 = vals["p50"]
        p90 = vals["p90"]
        assert p10 <= p50, f"Quantile ordering violation at {h}d: P10 ({p10}) > P50 ({p50})"
        assert p50 <= p90, f"Quantile ordering violation at {h}d: P50 ({p50}) > P90 ({p90})"


def test_metric_calculations():
    y_true = np.array([20000.0, 22000.0, 25000.0, 21000.0])
    y_pred = np.array([20500.0, 21500.0, 24500.0, 21500.0])

    metrics = calculate_metrics(y_true, y_pred)
    assert metrics["mae"] == 500.0
    assert metrics["rmse"] == 500.0
    assert metrics["smape"] > 0.0
    assert "directional_accuracy" in metrics
