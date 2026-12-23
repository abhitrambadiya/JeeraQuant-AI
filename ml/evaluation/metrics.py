"""
Quantitative Time Series Evaluation Metrics for JeeraQuant AI.
Calculates MAE, RMSE, WAPE, sMAPE, Directional Accuracy, Forecast Bias,
and Quantile Pinball Loss without data leakage.
"""

import numpy as np
from typing import Dict, Any, Union, List


def calculate_metrics(y_true: np.ndarray, y_pred: np.ndarray, y_lag: np.ndarray = None) -> Dict[str, float]:
    """
    Computes standard quantitative metrics between realized and forecasted series.
    y_true: actual observed prices (₹/quintal)
    y_pred: predicted prices (₹/quintal)
    y_lag: origin prices at time T (used for directional accuracy)
    """
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    mask = ~np.isnan(y_true) & ~np.isnan(y_pred)
    y_t = y_true[mask]
    y_p = y_pred[mask]

    if len(y_t) == 0:
        return {"mae": 0.0, "rmse": 0.0, "wape": 0.0, "smape": 0.0, "bias": 0.0, "directional_accuracy": 0.0}

    errors = y_p - y_t
    abs_errors = np.abs(errors)

    mae = float(np.mean(abs_errors))
    rmse = float(np.sqrt(np.mean(errors ** 2)))
    wape = float(np.sum(abs_errors) / (np.sum(y_t) + 1e-8) * 100.0)
    smape = float(np.mean(2.0 * abs_errors / (np.abs(y_t) + np.abs(y_p) + 1e-8)) * 100.0)
    bias = float(np.mean(errors))

    # Directional accuracy
    dir_acc = 0.0
    if y_lag is not None:
        y_l = np.asarray(y_lag, dtype=float)[mask]
        actual_dir = np.sign(y_t - y_l)
        pred_dir = np.sign(y_p - y_l)
        dir_acc = float(np.mean(actual_dir == pred_dir) * 100.0)

    return {
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "wape": round(wape, 2),
        "smape": round(smape, 2),
        "bias": round(bias, 2),
        "directional_accuracy": round(dir_acc, 2),
        "n_samples": int(len(y_t))
    }


def pinball_loss(y_true: np.ndarray, y_pred: np.ndarray, quantile: float) -> float:
    """Pinball (quantile) loss for assessing probabilistic interval calibrations."""
    errors = y_true - y_pred
    return float(np.mean(np.maximum(quantile * errors, (quantile - 1.0) * errors)))


def evaluate_intervals(y_true: np.ndarray, p10: np.ndarray, p90: np.ndarray) -> Dict[str, float]:
    """Calculates empirical 80% coverage and average interval width."""
    y = np.asarray(y_true, dtype=float)
    low = np.asarray(p10, dtype=float)
    high = np.asarray(p90, dtype=float)
    mask = ~np.isnan(y) & ~np.isnan(low) & ~np.isnan(high)
    if np.sum(mask) == 0:
        return {"coverage_80pct": 0.0, "mean_width": 0.0}

    covered = (y[mask] >= low[mask]) & (y[mask] <= high[mask])
    coverage = float(np.mean(covered) * 100.0)
    width = float(np.mean(high[mask] - low[mask]))
    return {
        "coverage_80pct": round(coverage, 2),
        "mean_width": round(width, 2)
    }
