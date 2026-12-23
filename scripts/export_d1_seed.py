"""
Exports local DuckDB analytical tables into SQLite/D1-compatible chunked SQL files
under cloudflare/.seed/ for seeding the Cloudflare D1 database.
"""

import os
import math
from datetime import date, datetime
from pathlib import Path
import duckdb

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DB_PATH = PROJECT_ROOT / "database" / "jeeraquant.duckdb"
OUT_DIR = PROJECT_ROOT / "cloudflare" / ".seed"

TABLES = [
    ("markets", ["market_id", "name", "state", "state_code", "district", "is_primary_benchmark", "market_type", "latitude", "longitude"]),
    ("mandi_prices", ["id", "market_id", "commodity_id", "trade_date", "modal_price", "min_price", "max_price", "arrival_quantity", "arrival_unit", "source_name", "source_record_id", "quality_status", "is_interpolated"]),
    ("futures_daily_prices", ["id", "contract_symbol", "trade_date", "open_price", "high_price", "low_price", "close_price", "settlement_price", "volume", "open_interest", "value", "source_name"]),
    ("weather_daily", ["id", "region_id", "observation_date", "temp_mean", "temp_max", "temp_min", "rainfall_mm", "humidity_pct", "solar_radiation", "heat_stress_flag", "source_name"]),
    ("export_statistics", ["id", "period_start", "period_end", "export_quantity_tonnes", "export_value_crores", "source_name"]),
    ("crop_production", ["id", "crop_year", "state", "district", "sown_area_hectares", "production_tonnes", "yield_kg_per_hectare", "source_name"]),
    ("model_registry", ["model_id", "algorithm", "version", "trained_at", "training_dataset_hash", "hyperparameters_json", "validation_metrics_json", "artifact_path", "training_duration_seconds", "status", "promoted_at"]),
    ("forecast_runs", ["run_id", "model_id", "generated_at", "forecast_origin", "target_market", "ensemble_weights_json", "status"]),
    ("forecast_values", ["id", "forecast_run_id", "target_date", "horizon_days", "predicted_price", "p10", "p50", "p90", "expected_pct_change", "expected_direction", "model_id"]),
    ("forecast_scenarios", ["id", "forecast_run_id", "scenario_name", "target_date", "horizon_days", "scenario_price", "delta_from_base", "assumptions_json"]),
    ("backtest_runs", ["run_id", "model_id", "validation_method", "start_origin", "end_origin", "overall_mae", "overall_rmse", "overall_mape", "directional_accuracy", "coverage_80pct", "metrics_by_horizon_json", "metrics_by_season_json", "executed_at"]),
    ("backtest_predictions", ["id", "run_id", "forecast_origin", "horizon_days", "target_date", "actual_price", "predicted_price", "p10", "p90", "residual"]),
    ("source_sync_history", ["id", "source_name", "sync_started_at", "sync_completed_at", "status", "records_added", "records_updated", "error_message", "freshness_timestamp"]),
]

MAX_ROWS_PER_FILE = 1500
ROWS_PER_INSERT = 40


def sql_literal(val) -> str:
    if val is None:
        return "NULL"
    if isinstance(val, bool):
        return "1" if val else "0"
    if isinstance(val, (int, float)):
        if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
            return "NULL"
        return repr(val)
    if isinstance(val, datetime):
        return "'" + val.strftime("%Y-%m-%d %H:%M:%S") + "'"
    if isinstance(val, date):
        return "'" + val.strftime("%Y-%m-%d") + "'"
    s = str(val).replace("'", "''")
    return "'" + s + "'"


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for f in OUT_DIR.glob("*.sql"):
        f.unlink()

    con = duckdb.connect(str(DB_PATH), read_only=True)
    file_idx = 1
    try:
        for table, desired_cols in TABLES:
            existing_cols = {r[0] for r in con.execute(f"DESCRIBE {table}").fetchall()}
            cols = [c for c in desired_cols if c in existing_cols]
            rows = con.execute(f"SELECT {', '.join(cols)} FROM {table}").fetchall()
            if not rows:
                continue

            col_list = ", ".join(cols)
            for chunk_start in range(0, len(rows), MAX_ROWS_PER_FILE):
                chunk = rows[chunk_start : chunk_start + MAX_ROWS_PER_FILE]
                stmts = []
                for batch_start in range(0, len(chunk), ROWS_PER_INSERT):
                    batch = chunk[batch_start : batch_start + ROWS_PER_INSERT]
                    values_sql = ",\n".join(
                        "(" + ", ".join(sql_literal(v) for v in r) + ")" for r in batch
                    )
                    stmts.append(f"INSERT OR REPLACE INTO {table} ({col_list}) VALUES\n{values_sql};")
                out_file = OUT_DIR / f"{file_idx:03d}_{table}.sql"
                out_file.write_text("\n".join(stmts) + "\n", encoding="utf-8")
                file_idx += 1
            print(f"Exported {table}: {len(rows)} rows")
    finally:
        con.close()

    print(f"Done: wrote {file_idx - 1} SQL chunk files to {OUT_DIR}")


if __name__ == "__main__":
    main()
