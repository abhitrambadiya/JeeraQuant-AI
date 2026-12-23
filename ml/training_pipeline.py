"""
End-to-End Training, Validation, and Forecasting Pipeline for JeeraQuant AI.
Orchestrates feature preparation, multi-model training, model registration,
walk-forward backtesting, and live 90-day forecast generation.
"""

import os
import json
import logging
from datetime import datetime, date, timedelta
from typing import Dict, Any, Optional
import numpy as np
import pandas as pd
from backend.core.database import db_manager
from ml.features import FeatureEngineer
from ml.lightgbm.model import LightGBMForecaster
from ml.catboost.model import CatBoostForecaster
from ml.sarimax.model import SarimaxForecaster
from ml.tft.model import TFTForecaster
from ml.baselines.baselines import BaselineForecaster
from ml.ensemble.engine import EnsembleEngine
from ml.evaluation.backtester import WalkForwardBacktester

logger = logging.getLogger("jeeraquant.pipeline")


class TrainingPipeline:
    def __init__(self, target_market: str = "unjha"):
        self.target_market = target_market.lower()

    def run_full_pipeline(self, tune_optuna: bool = False, optuna_trials: int = 15) -> Dict[str, Any]:
        """
        Executes end-to-end training cycle:
        1. Feature dataset generation
        2. Model fitting (Baselines, LightGBM, CatBoost, SARIMAX, TFT)
        3. Model registration
        4. Chronological walk-forward backtest
        5. Live 90-day trajectory & scenario generation
        """
        logger.info(f"=== INITIATING FULL ML PIPELINE FOR {self.target_market.upper()} ===")
        start_time = datetime.now()

        print("[PIPELINE] Step 1: Feature Engineering...", flush=True)
        fe = FeatureEngineer(target_market=self.target_market)
        df_feat = fe.prepare_dataset()
        print(f"[PIPELINE] Features ready: {df_feat.shape}", flush=True)

        split_idx = int(len(df_feat) * 0.85)
        df_train = df_feat.iloc[:split_idx]
        df_val = df_feat.iloc[split_idx:]

        print("[PIPELINE] Step 2a: Training LightGBM...", flush=True)
        lgb = LightGBMForecaster(target_market=self.target_market)
        lgb_results = lgb.fit_all_horizons(df_train, tune_optuna=tune_optuna, optuna_trials=optuna_trials)
        print("[PIPELINE] LightGBM done.", flush=True)

        print("[PIPELINE] Step 2b: Training CatBoost...", flush=True)
        cb = CatBoostForecaster(target_market=self.target_market)
        cb_results = cb.fit_all_horizons(df_train)
        print("[PIPELINE] CatBoost done.", flush=True)

        print("[PIPELINE] Step 2c: Fitting SARIMAX...", flush=True)
        sarimax = SarimaxForecaster(target_market=self.target_market)
        sarimax.fit(df_train)
        print("[PIPELINE] SARIMAX done.", flush=True)

        print("[PIPELINE] Step 2d: Fitting PyTorch TFT...", flush=True)
        tft = TFTForecaster(target_market=self.target_market)
        try:
            tft.fit(df_train, epochs=10)
            print("[PIPELINE] TFT done.", flush=True)
        except Exception as e:
            print(f"[PIPELINE] TFT error: {e}", flush=True)

        print("[PIPELINE] Step 3: Registering models...", flush=True)
        con = db_manager.get_connection()
        try:
            duration = (datetime.now() - start_time).total_seconds()
            con.execute("""
                INSERT OR REPLACE INTO model_registry (
                    model_id, algorithm, version, trained_at, training_dataset_hash,
                    hyperparameters_json, validation_metrics_json, artifact_path,
                    training_duration_seconds, status
                ) VALUES (?, ?, '1.0.0', CURRENT_TIMESTAMP, ?, ?, ?, ?, ?, 'ACTIVE')
            """, (
                f"lgb_{self.target_market}_v1", "LightGBM", f"rows_{len(df_train)}",
                json.dumps({"horizons": [1, 7, 15, 30, 60, 90]}),
                json.dumps(lgb_results), f"models/checkpoints/lightgbm/lgb_{self.target_market}.joblib",
                duration
            ))

            con.execute("""
                INSERT OR REPLACE INTO model_registry (
                    model_id, algorithm, version, trained_at, training_dataset_hash,
                    hyperparameters_json, validation_metrics_json, artifact_path,
                    training_duration_seconds, status
                ) VALUES (?, ?, '1.0.0', CURRENT_TIMESTAMP, ?, ?, ?, ?, ?, 'ACTIVE')
            """, (
                f"catboost_{self.target_market}_v1", "CatBoost", f"rows_{len(df_train)}",
                json.dumps({"horizons": [1, 7, 15, 30, 60, 90]}),
                json.dumps(cb_results), f"models/checkpoints/catboost/catboost_{self.target_market}.joblib",
                duration
            ))
        finally:
            con.close()

        # Step 4: Run Walk-Forward Backtest
        logger.info("Executing walk-forward chronological backtest...")
        backtester = WalkForwardBacktester(target_market=self.target_market)
        bt_results = backtester.run_backtest(df_feat, start_origin_date="2024-01-01", end_origin_date="2025-10-01", step_days=45)

        # Step 5: Generate Live Out-of-Sample 90-Day Forecast
        logger.info("Generating live out-of-sample 90-day forecast...")
        latest_row = df_feat.iloc[-1]
        latest_price = float(latest_row["modal_price"])
        origin_date = df_feat.index[-1].date()

        # Gather predictions from each model
        model_predictions = {
            "lightgbm": lgb.predict(latest_row, latest_price),
            "catboost": cb.predict(latest_row, latest_price),
            "sarimax": sarimax.predict(latest_price),
            "tft": tft.predict(latest_row, latest_price)
        }

        # Ensemble
        ensemble = EnsembleEngine(target_market=self.target_market)
        ensemble_forecasts = ensemble.combine_predictions(model_predictions, latest_price)

        # Generate complete daily 90-day trajectory via spline interpolation between anchor horizons
        trajectory = []
        anchor_days = [0, 1, 7, 15, 30, 60, 90]
        anchor_prices = [latest_price] + [ensemble_forecasts[h]["predicted_price"] for h in [1, 7, 15, 30, 60, 90]]
        anchor_p10 = [latest_price] + [ensemble_forecasts[h]["p10"] for h in [1, 7, 15, 30, 60, 90]]
        anchor_p90 = [latest_price] + [ensemble_forecasts[h]["p90"] for h in [1, 7, 15, 30, 60, 90]]

        for d in range(1, 91):
            target_d = origin_date + timedelta(days=d)
            # Piecewise linear interpolation
            interp_p = float(np.interp(d, anchor_days, anchor_prices))
            interp_p10 = float(np.interp(d, anchor_days, anchor_p10))
            interp_p90 = float(np.interp(d, anchor_days, anchor_p90))
            trajectory.append({
                "day": d,
                "date": target_d.strftime("%Y-%m-%d"),
                "predicted_price": round(interp_p, 2),
                "p10": round(interp_p10, 2),
                "p90": round(interp_p90, 2)
            })

        # Scenarios
        scenarios = ensemble.generate_scenarios(ensemble_forecasts, latest_price)

        # Step 6: Persist Forecast to DuckDB
        forecast_run_id = f"FC_{self.target_market}_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
        con = db_manager.get_connection()
        try:
            con.execute("""
                INSERT OR REPLACE INTO forecast_runs (
                    run_id, model_id, generated_at, forecast_origin, target_market, ensemble_weights_json, status
                ) VALUES (?, 'ensemble_v1', CURRENT_TIMESTAMP, ?, ?, ?, 'ACTIVE')
            """, (forecast_run_id, origin_date, self.target_market, json.dumps(ensemble_forecasts[90]["model_weights"])))

            for h, vals in ensemble_forecasts.items():
                target_dt = origin_date + timedelta(days=h)
                con.execute("""
                    INSERT OR REPLACE INTO forecast_values (
                        id, forecast_run_id, target_date, horizon_days, predicted_price,
                        p10, p50, p90, expected_pct_change, expected_direction, model_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ensemble_v1')
                """, (
                    f"FV_{forecast_run_id}_{h}", forecast_run_id, target_dt, h,
                    vals["predicted_price"], vals["p10"], vals["p50"], vals["p90"],
                    vals["expected_pct_change"], vals["direction"]
                ))

            for s_name, s_vals in scenarios.items():
                for h, s_p in s_vals.items():
                    target_dt = origin_date + timedelta(days=h)
                    delta = s_p - ensemble_forecasts[h]["predicted_price"]
                    con.execute("""
                        INSERT OR REPLACE INTO forecast_scenarios (
                            id, forecast_run_id, scenario_name, target_date, horizon_days,
                            scenario_price, delta_from_base, assumptions_json
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """, (
                        f"SC_{forecast_run_id}_{s_name}_{h}", forecast_run_id, s_name, target_dt, h,
                        s_p, delta, json.dumps({"scenario": s_name, "horizon": h})
                    ))
        finally:
            con.close()

        logger.info(f"=== FULL PIPELINE COMPLETED FOR {self.target_market.upper()} in {duration:.1f}s ===")

        return {
            "status": "SUCCESS",
            "forecast_run_id": forecast_run_id,
            "origin_date": origin_date.strftime("%Y-%m-%d"),
            "latest_price": latest_price,
            "forecasts": ensemble_forecasts,
            "trajectory_sample": trajectory[:15],
            "scenarios": scenarios,
            "backtest_summary": bt_results["overall"],
            "feature_importances": dict(list(lgb.feature_importances_.items())[:15])
        }
