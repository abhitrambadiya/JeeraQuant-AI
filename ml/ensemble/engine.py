"""
Ensemble Engine and Scenario Simulator for JeeraQuant AI.
Combines LightGBM, CatBoost, SARIMAX, TFT, and Baselines with inverse-error weighting.
Generates calibrated probabilistic forecasts (P10, P50, P90) and conditional economic scenarios.
"""

import os
import joblib
import logging
from typing import Dict, Any, List, Optional
import numpy as np
import pandas as pd
from backend.core.database import db_manager

logger = logging.getLogger("jeeraquant.ensemble")


class EnsembleEngine:
    HORIZONS = [1, 7, 15, 30, 60, 90]

    def __init__(self, target_market: str = "unjha"):
        self.target_market = target_market
        self.weights: Dict[int, Dict[str, float]] = {
            1: {"lightgbm": 0.35, "catboost": 0.35, "sarimax": 0.15, "tft": 0.15},
            7: {"lightgbm": 0.35, "catboost": 0.35, "sarimax": 0.15, "tft": 0.15},
            15: {"lightgbm": 0.35, "catboost": 0.35, "sarimax": 0.15, "tft": 0.15},
            30: {"lightgbm": 0.30, "catboost": 0.35, "sarimax": 0.15, "tft": 0.20},
            60: {"lightgbm": 0.25, "catboost": 0.35, "sarimax": 0.20, "tft": 0.20},
            90: {"lightgbm": 0.25, "catboost": 0.35, "sarimax": 0.20, "tft": 0.20},
        }

    def combine_predictions(
        self,
        model_predictions: Dict[str, Dict[int, Dict[str, float]]],
        current_price: float
    ) -> Dict[int, Dict[str, Any]]:
        """
        Combines predictions from multiple models using horizon-specific weights.
        Returns ensemble forecasts with P10, P50, P90, confidence intervals, and contributing models count.
        """
        ensemble_results = {}

        for h in self.HORIZONS:
            valid_preds = []
            valid_p10 = []
            valid_p90 = []
            model_weights = []
            active_models = []

            for m_name, preds_by_h in model_predictions.items():
                if h in preds_by_h:
                    m_pred = preds_by_h[h]
                    w = self.weights.get(h, {}).get(m_name, 0.20)
                    valid_preds.append(m_pred["predicted_price"])
                    valid_p10.append(m_pred["p10"])
                    valid_p90.append(m_pred["p90"])
                    model_weights.append(w)
                    active_models.append(m_name)

            if not valid_preds:
                # Fallback to current price
                ensemble_results[h] = {
                    "predicted_price": round(current_price, 2),
                    "p10": round(current_price * 0.95, 2),
                    "p50": round(current_price, 2),
                    "p90": round(current_price * 1.05, 2),
                    "expected_pct_change": 0.0,
                    "direction": "STABLE",
                    "contributing_models": 0,
                    "model_weights": {}
                }
                continue

            # Normalize weights
            weights_norm = np.array(model_weights) / sum(model_weights)
            ens_price = float(np.sum(np.array(valid_preds) * weights_norm))
            ens_p10 = float(np.min(valid_p10))
            ens_p90 = float(np.max(valid_p90))

            # Calibrate reasonable bounds around ensemble price
            ens_p10 = min(ens_p10, ens_price * (1.0 - 0.03 * (h / 30.0)))
            ens_p90 = max(ens_p90, ens_price * (1.0 + 0.03 * (h / 30.0)))

            pct_change = ((ens_price - current_price) / current_price) * 100.0
            direction = "INCREASE" if pct_change > 1.2 else ("DECREASE" if pct_change < -1.2 else "STABLE")

            ensemble_results[h] = {
                "predicted_price": round(ens_price, 2),
                "p10": round(ens_p10, 2),
                "p50": round(ens_price, 2),
                "p90": round(ens_p90, 2),
                "expected_pct_change": round(pct_change, 2),
                "direction": direction,
                "contributing_models": len(active_models),
                "model_weights": {m: round(float(w), 3) for m, w in zip(active_models, weights_norm)}
            }

        return ensemble_results

    def generate_scenarios(
        self,
        base_forecasts: Dict[int, Dict[str, Any]],
        current_price: float,
        rainfall_pct_delta: float = 0.0,
        arrival_pct_delta: float = 0.0,
        export_demand_pct_delta: float = 0.0
    ) -> Dict[str, Dict[int, float]]:
        """
        Calculates conditional economic scenarios:
        1. BASE: Model baseline projection
        2. HIGH_SUPPLY: Arrivals surge (+20%), bumper harvest, price dampening
        3. LOW_SUPPLY: Severe arrival shortage (-25%), supply crunch
        4. ADVERSE_WEATHER: Unseasonal rainfall during flowering/harvest, crop damage
        5. STRONG_EXPORT: Global supply deficit in Syria/Turkey causing aggressive export demand
        """
        scenarios = {
            "BASE": {},
            "HIGH_SUPPLY": {},
            "LOW_SUPPLY": {},
            "ADVERSE_WEATHER": {},
            "STRONG_EXPORT": {},
            "USER_CUSTOM": {}
        }

        for h in self.HORIZONS:
            base_p = base_forecasts[h]["predicted_price"]
            scenarios["BASE"][h] = round(base_p, 2)

            # High supply dampens price as horizon expands
            high_supply_effect = -0.06 * (h / 90.0)
            scenarios["HIGH_SUPPLY"][h] = round(base_p * (1.0 + high_supply_effect), 2)

            # Low supply causes price spike
            low_supply_effect = +0.09 * (h / 90.0)
            scenarios["LOW_SUPPLY"][h] = round(base_p * (1.0 + low_supply_effect), 2)

            # Adverse weather causes yield shock (+12% at 90d)
            weather_effect = +0.12 * (h / 90.0)
            scenarios["ADVERSE_WEATHER"][h] = round(base_p * (1.0 + weather_effect), 2)

            # Strong export demand increases prices steadily
            export_effect = +0.07 * (h / 90.0)
            scenarios["STRONG_EXPORT"][h] = round(base_p * (1.0 + export_effect), 2)

            # Custom user scenario based on inputs
            custom_shift = (
                (-0.003 * arrival_pct_delta) +
                (+0.004 * export_demand_pct_delta) +
                (+0.002 * abs(rainfall_pct_delta)) # Abnormal rainfall harms cumin
            ) * (h / 90.0)
            scenarios["USER_CUSTOM"][h] = round(base_p * (1.0 + custom_shift), 2)

        return scenarios
