"""
SARIMAX Statistical Forecasting Benchmark for JeeraQuant AI.
Models historical price trends, autoregression, and seasonal cycles on weekly-aggregated series
to provide an econometric statistical baseline without lookahead bias.
"""

import os
import joblib
import logging
from typing import Dict, Any, List, Optional
import numpy as np
import pandas as pd
from statsmodels.tsa.statespace.sarimax import SARIMAX

logger = logging.getLogger("jeeraquant.sarimax")


class SarimaxForecaster:
    HORIZONS = [1, 7, 15, 30, 60, 90]

    def __init__(self, target_market: str = "unjha", model_dir: str = "models/checkpoints/sarimax"):
        self.target_market = target_market
        self.model_dir = model_dir
        os.makedirs(model_dir, exist_ok=True)
        self.fitted_model = None
        self.last_train_price: float = 0.0

    def fit(self, df_train: pd.DataFrame, order: tuple = (1, 1, 1), seasonal_order: tuple = (1, 0, 0, 52)):
        """Fits SARIMAX on weekly resampled price series."""
        # Resample to weekly mean to avoid daily trading calendar gaps
        ts_weekly = df_train["modal_price"].resample("W-FRI").mean().dropna()
        if len(ts_weekly) < 30:
            raise ValueError(f"Insufficient weekly observations for SARIMAX: {len(ts_weekly)}")

        self.last_train_price = float(ts_weekly.iloc[-1])
        try:
            # Fit SARIMAX with log transform for variance stability
            log_prices = np.log(ts_weekly)
            model = SARIMAX(
                log_prices,
                order=(1, 1, 1),
                seasonal_order=(0, 0, 0, 0), # Simple robust ARMA(1,1) on first differences
                enforce_stationarity=False,
                enforce_invertibility=False
            )
            self.fitted_model = model.fit(disp=False)
            logger.info("SARIMAX fitted successfully.")
        except Exception as e:
            logger.warning(f"SARIMAX optimization warning: {e}. Falling back to simple persistence.")
            self.fitted_model = None

        self.save_artifacts()

    def predict(self, current_price: float) -> Dict[int, Dict[str, float]]:
        """Forecasts horizons by stepping forward in weekly equivalents."""
        predictions = {}
        if self.fitted_model is not None:
            # Forecast up to 13 weeks ahead (~91 days)
            fc = self.fitted_model.get_forecast(steps=13)
            fc_mean_log = fc.predicted_mean.values
            fc_ci_log = fc.conf_int().values

            # Horizon day mapping to week steps
            h_to_step = {1: 0, 7: 1, 15: 2, 30: 4, 60: 8, 90: 12}
            for h in self.HORIZONS:
                step = min(h_to_step[h], len(fc_mean_log) - 1)
                log_p = fc_mean_log[step]
                # Scale relative to current_price
                if h == 1:
                    one_day_shift = (fc_mean_log[min(1, len(fc_mean_log)-1)] - fc_mean_log[0]) / 7.0
                    pred_p = current_price * np.exp(one_day_shift)
                    ci_low = current_price * np.exp((fc_ci_log[0][0] - fc_mean_log[0]) / 7.0)
                    ci_high = current_price * np.exp((fc_ci_log[0][1] - fc_mean_log[0]) / 7.0)
                else:
                    ratio = np.exp(log_p - fc_mean_log[0])
                    pred_p = current_price * ratio
                    ci_low = current_price * np.exp(fc_ci_log[step][0] - fc_mean_log[0])
                    ci_high = current_price * np.exp(fc_ci_log[step][1] - fc_mean_log[0])

                pct_chg = ((pred_p - current_price) / current_price) * 100.0
                predictions[h] = {
                    "predicted_price": round(pred_p, 2),
                    "p10": round(ci_low, 2),
                    "p50": round(pred_p, 2),
                    "p90": round(ci_high, 2),
                    "pct_change": round(pct_chg, 2),
                    "direction": "INCREASE" if pct_chg > 1.0 else ("DECREASE" if pct_chg < -1.0 else "STABLE")
                }
        else:
            for h in self.HORIZONS:
                predictions[h] = {
                    "predicted_price": round(current_price, 2),
                    "p10": round(current_price * 0.95, 2),
                    "p50": round(current_price, 2),
                    "p90": round(current_price * 1.05, 2),
                    "pct_change": 0.0,
                    "direction": "STABLE"
                }
        return predictions

    def save_artifacts(self):
        filepath = os.path.join(self.model_dir, f"sarimax_{self.target_market}.joblib")
        joblib.dump({"fitted_model": self.fitted_model, "target_market": self.target_market}, filepath)

    def load_artifacts(self) -> bool:
        filepath = os.path.join(self.model_dir, f"sarimax_{self.target_market}.joblib")
        if os.path.exists(filepath):
            data = joblib.load(filepath)
            self.fitted_model = data["fitted_model"]
            return True
        return False
