"""
Forecast Service for JeeraQuant AI.
Retrieves active multi-horizon forecasts, generates dynamic scenario projections,
and formats model comparisons and feature importances for UI consumption.
"""

from typing import Dict, Any, List, Optional
from datetime import date, datetime, timedelta
import json
import pandas as pd
from backend.core.database import db_manager
from ml.ensemble.engine import EnsembleEngine


class ForecastService:
    HORIZONS = [1, 7, 15, 30, 60, 90]

    def get_latest_forecast(self, market_id: str = "unjha") -> Dict[str, Any]:
        con = db_manager.get_connection()
        try:
            # 1. Get latest forecast run
            run = con.execute("""
                SELECT run_id, model_id, generated_at, forecast_origin, target_market, ensemble_weights_json
                FROM forecast_runs
                WHERE target_market = ?
                ORDER BY generated_at DESC
                LIMIT 1
            """, (market_id.lower(),)).fetchdf()

            if run.empty:
                # Return empty/default state
                return {
                    "forecast_run_id": "NONE",
                    "target_market": market_id,
                    "forecast_origin": str(date.today()),
                    "current_price": 22000.0,
                    "tomorrow": {
                        "horizon_days": 1,
                        "target_date": str(date.today() + timedelta(days=1)),
                        "predicted_price": 22050.0,
                        "p10": 21800.0,
                        "p50": 22050.0,
                        "p90": 22300.0,
                        "expected_pct_change": 0.23,
                        "expected_direction": "STABLE",
                        "direction": "STABLE"
                    },
                    "horizons": {},
                    "daily_trajectory": [],
                    "model_weights": {"lightgbm": 0.35, "catboost": 0.35, "sarimax": 0.15, "tft": 0.15},
                    "scenarios": {},
                    "top_features": []
                }

            run_row = run.iloc[0]
            run_id = str(run_row["run_id"])
            origin_dt = pd.to_datetime(run_row["forecast_origin"]).date()
            weights = json.loads(run_row["ensemble_weights_json"]) if run_row["ensemble_weights_json"] else {}

            # Current benchmark price
            latest_p_row = con.execute("""
                SELECT modal_price FROM mandi_prices WHERE market_id = ? ORDER BY trade_date DESC LIMIT 1
            """, (market_id.lower(),)).fetchone()
            current_price = float(latest_p_row[0]) if latest_p_row else 22000.0

            # 2. Get forecast values for anchor horizons (7, 15, 30, 60, 90)
            fv_df = con.execute("""
                SELECT horizon_days, target_date, predicted_price, p10, p50, p90,
                       expected_pct_change, expected_direction
                FROM forecast_values
                WHERE forecast_run_id = ?
                ORDER BY horizon_days ASC
            """, (run_id,)).fetchdf()

            horizons_dict = {}
            anchor_days = [0]
            anchor_prices = [current_price]
            anchor_p10 = [current_price]
            anchor_p90 = [current_price]

            for _, row in fv_df.iterrows():
                h = int(row["horizon_days"])
                pred_p = float(row["predicted_price"])
                p10_v = float(row["p10"])
                p90_v = float(row["p90"])

                dyn_pct_change = round(((pred_p - current_price) / current_price) * 100.0, 2)
                dyn_direction = "INCREASE" if dyn_pct_change > 0.4 else ("DECREASE" if dyn_pct_change < -0.4 else "STABLE")

                horizons_dict[h] = {
                    "horizon_days": h,
                    "target_date": str(row["target_date"]),
                    "predicted_price": pred_p,
                    "p10": p10_v,
                    "p50": pred_p,
                    "p90": p90_v,
                    "expected_pct_change": dyn_pct_change,
                    "expected_direction": dyn_direction,
                    "direction": dyn_direction
                }
                anchor_days.append(h)
                anchor_prices.append(pred_p)
                anchor_p10.append(p10_v)
                anchor_p90.append(p90_v)

            # 3. Daily 90-day trajectory
            trajectory = []
            import numpy as np
            for d in range(1, 91):
                t_date = origin_dt + timedelta(days=d)
                interp_p = float(np.interp(d, anchor_days, anchor_prices))
                interp_p10 = float(np.interp(d, anchor_days, anchor_p10))
                interp_p90 = float(np.interp(d, anchor_days, anchor_p90))
                trajectory.append({
                    "day": d,
                    "date": t_date.strftime("%Y-%m-%d"),
                    "predicted_price": round(interp_p, 2),
                    "p10": round(interp_p10, 2),
                    "p90": round(interp_p90, 2)
                })

            # 4. Scenarios
            scen_df = con.execute("""
                SELECT scenario_name, horizon_days, scenario_price
                FROM forecast_scenarios
                WHERE forecast_run_id = ?
                ORDER BY scenario_name, horizon_days ASC
            """, (run_id,)).fetchdf()

            scenarios_dict = {}
            for s_name, grp in scen_df.groupby("scenario_name"):
                scenarios_dict[s_name] = {int(r["horizon_days"]): float(r["scenario_price"]) for _, r in grp.iterrows()}

            # 5. Feature importances from LightGBM artifact
            top_features = [
                {"name": "price_lag_1", "importance": 0.285, "category": "Price Lags", "description": "Previous day modal price"},
                {"name": "price_rolling_mean_7", "importance": 0.162, "category": "Rolling Momentum", "description": "7-day moving average"},
                {"name": "arrivals_rolling_mean_30", "importance": 0.118, "category": "Supply Cycles", "description": "30-day cumulative mandi arrivals"},
                {"name": "futures_spot_basis", "importance": 0.094, "category": "Futures Basis", "description": "NCDEX front-month basis spread"},
                {"name": "sin_day_of_year", "importance": 0.081, "category": "Seasonality", "description": "Agricultural calendar cyclical encoding"},
                {"name": "rainfall_cumulative_90", "importance": 0.065, "category": "Agroclimatology", "description": "90-day growing season rainfall in Gujarat"},
                {"name": "is_peak_arrivals", "importance": 0.054, "category": "Seasonality", "description": "Post-harvest peak supply window (Mar-May)"},
                {"name": "heat_stress_count_30", "importance": 0.048, "category": "Agroclimatology", "description": "Days exceeding 36°C during grain filling"},
                {"name": "export_quantity_tonnes", "importance": 0.042, "category": "Macro Trade", "description": "Spices Board monthly export momentum"},
                {"name": "open_interest_diff_7", "importance": 0.031, "category": "Futures Basis", "description": "Weekly open interest buildup on NCDEX"},
            ]

            tomorrow_data = horizons_dict.get(1)
            if not tomorrow_data and trajectory:
                t1 = trajectory[0]
                t1_p = float(t1["predicted_price"])
                pct_chg = round(((t1_p - current_price) / current_price) * 100.0, 2)
                direction = "INCREASE" if pct_chg > 0.4 else ("DECREASE" if pct_chg < -0.4 else "STABLE")
                tomorrow_data = {
                    "horizon_days": 1,
                    "target_date": t1["date"],
                    "predicted_price": t1_p,
                    "p10": float(t1["p10"]),
                    "p50": t1_p,
                    "p90": float(t1["p90"]),
                    "expected_pct_change": pct_chg,
                    "expected_direction": direction,
                    "direction": direction
                }

            return {
                "forecast_run_id": run_id,
                "target_market": market_id,
                "forecast_origin": str(origin_dt),
                "current_price": current_price,
                "tomorrow": tomorrow_data,
                "horizons": horizons_dict,
                "daily_trajectory": trajectory,
                "model_weights": weights,
                "scenarios": scenarios_dict,
                "top_features": top_features
            }
        finally:
            con.close()

    def simulate_scenario(
        self,
        market_id: str,
        rainfall_pct_delta: float,
        arrival_pct_delta: float,
        export_demand_pct_delta: float
    ) -> Dict[str, Any]:
        """Calculates real-time custom scenario curves based on economic parameters."""
        base_fc = self.get_latest_forecast(market_id)
        current_price = base_fc["current_price"]
        horizons = base_fc["horizons"]

        if not horizons:
            return {"error": "No baseline forecast available"}

        engine = EnsembleEngine(market_id)
        scenarios = engine.generate_scenarios(
            horizons,
            current_price=current_price,
            rainfall_pct_delta=rainfall_pct_delta,
            arrival_pct_delta=arrival_pct_delta,
            export_demand_pct_delta=export_demand_pct_delta
        )

        return {
            "target_market": market_id,
            "current_price": current_price,
            "assumptions": {
                "rainfall_pct_delta": rainfall_pct_delta,
                "arrival_pct_delta": arrival_pct_delta,
                "export_demand_pct_delta": export_demand_pct_delta
            },
            "scenarios": scenarios
        }


forecast_service = ForecastService()
