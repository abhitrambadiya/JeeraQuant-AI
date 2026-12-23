"""
Centralized Feature Engineering Engine for JeeraQuant AI.
Constructs leakage-free, point-in-time features for tabular and deep learning time series models.
Enforces strict chronological cutoff at forecast origin T.
"""

import os
import math
import logging
from datetime import datetime, date, timedelta
from typing import List, Dict, Any, Tuple, Optional
import numpy as np
import pandas as pd
from backend.core.database import db_manager

logger = logging.getLogger("jeeraquant.features")


class FeatureEngineer:
    HORIZONS = [1, 7, 15, 30, 60, 90]
    WINDOWS = [7, 14, 30, 60, 90]
    LAGS = [1, 3, 7, 14, 30, 60, 90, 180]

    def __init__(self, target_market: str = "unjha"):
        self.target_market = target_market.lower()

    def load_base_daily_dataset(self) -> pd.DataFrame:
        """
        Loads aligned daily historical dataset combining:
        - Primary mandi spot prices and arrivals
        - Front-month NCDEX futures settlements
        - Agroclimatology (weather: rainfall, temp, heat stress)
        - Export and production indicators
        Resamples to business-day frequency and fills market closures appropriately.
        """
        con = db_manager.get_connection()
        try:
            # Mandi prices for primary market
            df_mandi = con.execute("""
                SELECT trade_date, modal_price, min_price, max_price, arrival_quantity
                FROM mandi_prices
                WHERE market_id = ?
                ORDER BY trade_date ASC
            """, (self.target_market,)).fetchdf()

            if df_mandi.empty:
                raise ValueError(f"No mandi price data found for market {self.target_market}")

            df_mandi["trade_date"] = pd.to_datetime(df_mandi["trade_date"])
            df_mandi = df_mandi.set_index("trade_date").sort_index()

            # Resample to complete daily business calendar (Monday-Saturday)
            # Forward-fill up to 3 days for public holidays/Sundays
            df_full = df_mandi.asfreq("D")
            df_full["modal_price"] = df_full["modal_price"].ffill(limit=4)
            df_full["min_price"] = df_full["min_price"].ffill(limit=4)
            df_full["max_price"] = df_full["max_price"].ffill(limit=4)
            df_full["arrival_quantity"] = df_full["arrival_quantity"].fillna(0.0)

            # Futures data
            df_fut = con.execute("""
                SELECT trade_date, settlement_price, volume, open_interest
                FROM futures_daily_prices
                ORDER BY trade_date ASC
            """).fetchdf()

            if not df_fut.empty:
                df_fut["trade_date"] = pd.to_datetime(df_fut["trade_date"])
                df_fut_agg = df_fut.groupby("trade_date").agg({
                    "settlement_price": "first",
                    "volume": "sum",
                    "open_interest": "sum"
                }).sort_index()
                df_full = df_full.join(df_fut_agg, how="left")
                df_full["settlement_price"] = df_full["settlement_price"].ffill(limit=5)
                df_full["volume"] = df_full["volume"].fillna(0.0)
                df_full["open_interest"] = df_full["open_interest"].ffill(limit=5)
            else:
                df_full["settlement_price"] = df_full["modal_price"]
                df_full["volume"] = 0.0
                df_full["open_interest"] = 0.0

            # Weather data (North Gujarat)
            df_weather = con.execute("""
                SELECT observation_date as trade_date, temp_mean, temp_max, temp_min, rainfall_mm, heat_stress_flag
                FROM weather_daily
                WHERE region_id = 'gujarat_north'
                ORDER BY observation_date ASC
            """).fetchdf()

            if not df_weather.empty:
                df_weather["trade_date"] = pd.to_datetime(df_weather["trade_date"])
                df_weather = df_weather.set_index("trade_date").sort_index()
                df_full = df_full.join(df_weather, how="left")
                df_full["temp_mean"] = df_full["temp_mean"].ffill().bfill().fillna(26.5)
                df_full["temp_max"] = df_full["temp_max"].ffill().bfill().fillna(33.0)
                df_full["temp_min"] = df_full["temp_min"].ffill().bfill().fillna(19.0)
                df_full["rainfall_mm"] = df_full["rainfall_mm"].fillna(0.0)
                df_full["heat_stress_flag"] = df_full["heat_stress_flag"].fillna(False).astype(int)
            else:
                df_full["temp_mean"] = 26.5
                df_full["temp_max"] = 33.0
                df_full["temp_min"] = 19.0
                df_full["rainfall_mm"] = 0.0
                df_full["heat_stress_flag"] = 0

            return df_full.dropna(subset=["modal_price"])
        finally:
            con.close()

    def generate_features(self, df_base: pd.DataFrame) -> pd.DataFrame:
        """
        Builds feature matrix X and multi-horizon targets y_h.
        Guarantees zero future leakage by computing rolling windows with closed='left' or shift(1).
        """
        df = df_base.copy()
        price = df["modal_price"]

        # 1. Price Lags & Log Returns
        for lag in self.LAGS:
            df[f"price_lag_{lag}"] = price.shift(lag)
            df[f"log_return_{lag}"] = np.log(price / df[f"price_lag_{lag}"])

        # 2. Rolling Statistics (Using shift(1) to avoid including current/future price in lag calculations)
        price_shifted = price.shift(1)
        for w in self.WINDOWS:
            df[f"price_rolling_mean_{w}"] = price_shifted.rolling(w).mean()
            df[f"price_rolling_std_{w}"] = price_shifted.rolling(w).std()
            df[f"price_rolling_min_{w}"] = price_shifted.rolling(w).min()
            df[f"price_rolling_max_{w}"] = price_shifted.rolling(w).max()
            df[f"price_rolling_median_{w}"] = price_shifted.rolling(w).median()
            # Momentum: ratio of current lag-1 to rolling mean
            df[f"price_momentum_{w}"] = price_shifted / (df[f"price_rolling_mean_{w}"] + 1e-6)

        # 3. Supply Features (Arrivals)
        arrivals = df["arrival_quantity"].shift(1)
        for w in [7, 30, 60]:
            df[f"arrivals_rolling_mean_{w}"] = arrivals.rolling(w).mean()
        df["arrivals_momentum_30"] = arrivals / (df["arrivals_rolling_mean_30"] + 1e-6)

        # 4. Futures Basis
        if "settlement_price" in df:
            df["futures_spot_basis"] = df["settlement_price"].shift(1) - price_shifted
            df["futures_spot_basis_pct"] = df["futures_spot_basis"] / (price_shifted + 1e-6)
            df["open_interest_diff_7"] = df["open_interest"].shift(1) - df["open_interest"].shift(8)

        # 5. Seasonal / Calendar Features
        day_of_year = df.index.dayofyear
        month = df.index.month
        df["sin_day_of_year"] = np.sin(2 * np.pi * day_of_year / 365.25)
        df["cos_day_of_year"] = np.cos(2 * np.pi * day_of_year / 365.25)
        df["sin_month"] = np.sin(2 * np.pi * month / 12.0)
        df["cos_month"] = np.cos(2 * np.pi * month / 12.0)
        df["month"] = month

        # Agronomic calendar stages
        df["is_sowing_season"] = month.isin([10, 11, 12]).astype(int)
        df["is_flowering_season"] = month.isin([1, 2]).astype(int)
        df["is_harvest_season"] = month.isin([2, 3, 4]).astype(int)
        df["is_peak_arrivals"] = month.isin([3, 4, 5]).astype(int)

        # 6. Weather Rolling & Cumulative
        if "rainfall_mm" in df:
            rain_shift = df["rainfall_mm"].shift(1)
            df["rainfall_cumulative_30"] = rain_shift.rolling(30).sum()
            df["rainfall_cumulative_90"] = rain_shift.rolling(90).sum()
            df["heat_stress_count_30"] = df["heat_stress_flag"].shift(1).rolling(30).sum()

        # 7. Targets for Direct Multi-Horizon Forecasting
        # Target: Log-return from T to T+H: log(P_{T+H} / P_T)
        for h in self.HORIZONS:
            future_price = price.shift(-h)
            df[f"target_price_{h}"] = future_price
            df[f"target_log_return_{h}"] = np.log(future_price / price)

        return df

    def prepare_dataset(self) -> pd.DataFrame:
        """Executes full feature generation and saves to data/features/features.parquet."""
        df_base = self.load_base_daily_dataset()
        df_feat = self.generate_features(df_base)
        
        # Save to parquet
        out_path = f"data/features/features_{self.target_market}.parquet"
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        df_feat.to_parquet(out_path)
        logger.info(f"Generated feature dataset: {df_feat.shape} saved to {out_path}")
        return df_feat
