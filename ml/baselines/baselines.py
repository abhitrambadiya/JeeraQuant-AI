"""
Baseline Forecasting Models for JeeraQuant AI.
Establishes the minimum statistical performance benchmarks:
1. Last observed price (Random Walk)
2. Seasonal Naïve (365 days / 52 weeks lag)
3. Rolling Moving Average (30-day SMA)
4. Autoregressive AR(1)
"""

import numpy as np
import pandas as pd
from typing import Dict, Any, List


class BaselineForecaster:
    def __init__(self, method: str = "last_price"):
        self.method = method # "last_price", "seasonal_naive", "moving_average_30d", "ar1"
        self.ar_phi = 0.98 # Calibrated persistence coefficient

    def fit(self, df_train: pd.DataFrame):
        if self.method == "ar1":
            p = df_train["modal_price"].dropna().values
            if len(p) > 2:
                # OLS estimate for AR(1) coefficient
                y = p[1:]
                x = p[:-1]
                self.ar_phi = float(np.sum(x * y) / (np.sum(x ** 2) + 1e-6))
        return self

    def predict(self, origin_price: float, history_series: pd.Series, horizon_days: int) -> float:
        """
        Generates forecast for origin price at horizon_days.
        """
        if self.method == "last_price":
            return float(origin_price)
        elif self.method == "seasonal_naive":
            # 365 days ago if available, else last price
            if len(history_series) >= 365:
                return float(history_series.iloc[-365])
            return float(origin_price)
        elif self.method == "moving_average_30d":
            if len(history_series) >= 30:
                return float(history_series.iloc[-30:].mean())
            return float(origin_price)
        elif self.method == "ar1":
            # P_{T+h} = P_T * phi^h (or mean reversion)
            return float(origin_price * (self.ar_phi ** min(horizon_days, 10)))
        return float(origin_price)

    def predict_trajectory(self, origin_price: float, history_series: pd.Series, max_horizon: int = 90) -> List[float]:
        return [self.predict(origin_price, history_series, h) for h in range(1, max_horizon + 1)]
