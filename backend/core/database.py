"""
DuckDB Database Manager & Analytical Storage Engine for JeeraQuant AI.
Provides ACID local analytical queries, Parquet integration, schema migrations, and idempotent data operations.
"""

import os
import duckdb
from datetime import datetime
from typing import Optional, List, Dict, Any
import logging

logger = logging.getLogger("jeeraquant.database")

SCHEMA_SQL = """
-- Markets
CREATE TABLE IF NOT EXISTS markets (
    market_id VARCHAR PRIMARY KEY,
    name VARCHAR NOT NULL,
    state VARCHAR NOT NULL,
    state_code VARCHAR(4),
    district VARCHAR NOT NULL,
    is_primary_benchmark BOOLEAN DEFAULT FALSE,
    market_type VARCHAR,
    latitude DOUBLE,
    longitude DOUBLE,
    timezone VARCHAR DEFAULT 'Asia/Kolkata',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Commodities
CREATE TABLE IF NOT EXISTS commodities (
    commodity_id VARCHAR PRIMARY KEY,
    name VARCHAR NOT NULL,
    category VARCHAR DEFAULT 'Spices',
    variety VARCHAR,
    grade VARCHAR,
    standard_unit VARCHAR DEFAULT 'quintal',
    currency VARCHAR DEFAULT 'INR',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Mandi Daily Prices
CREATE TABLE IF NOT EXISTS mandi_prices (
    id VARCHAR PRIMARY KEY,
    market_id VARCHAR NOT NULL,
    commodity_id VARCHAR NOT NULL,
    trade_date DATE NOT NULL,
    modal_price DOUBLE NOT NULL,
    min_price DOUBLE,
    max_price DOUBLE,
    arrival_quantity DOUBLE,
    arrival_unit VARCHAR DEFAULT 'quintal',
    source_name VARCHAR NOT NULL,
    source_record_id VARCHAR,
    published_at TIMESTAMP,
    ingested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    quality_status VARCHAR DEFAULT 'VERIFIED',
    is_interpolated BOOLEAN DEFAULT FALSE,
    UNIQUE(market_id, commodity_id, trade_date, source_name)
);

-- Mandi Arrivals Detailed
CREATE TABLE IF NOT EXISTS mandi_arrivals (
    id VARCHAR PRIMARY KEY,
    market_id VARCHAR NOT NULL,
    trade_date DATE NOT NULL,
    arrival_volume DOUBLE NOT NULL,
    arrival_unit VARCHAR DEFAULT 'quintal',
    source_name VARCHAR NOT NULL,
    ingested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Futures Contracts
CREATE TABLE IF NOT EXISTS futures_contracts (
    contract_symbol VARCHAR PRIMARY KEY,
    commodity_id VARCHAR NOT NULL,
    expiry_date DATE NOT NULL,
    contract_month VARCHAR,
    tick_size DOUBLE,
    lot_size INT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Futures Daily Prices
CREATE TABLE IF NOT EXISTS futures_daily_prices (
    id VARCHAR PRIMARY KEY,
    contract_symbol VARCHAR NOT NULL,
    trade_date DATE NOT NULL,
    open_price DOUBLE,
    high_price DOUBLE,
    low_price DOUBLE,
    close_price DOUBLE,
    settlement_price DOUBLE NOT NULL,
    volume INT,
    open_interest INT,
    value DOUBLE,
    source_name VARCHAR NOT NULL,
    ingested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(contract_symbol, trade_date)
);

-- Futures Roll Events
CREATE TABLE IF NOT EXISTS futures_roll_events (
    id VARCHAR PRIMARY KEY,
    roll_date DATE NOT NULL,
    from_contract VARCHAR NOT NULL,
    to_contract VARCHAR NOT NULL,
    roll_spread DOUBLE,
    method VARCHAR,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Daily Weather
CREATE TABLE IF NOT EXISTS weather_daily (
    id VARCHAR PRIMARY KEY,
    region_id VARCHAR NOT NULL,
    observation_date DATE NOT NULL,
    temp_mean DOUBLE,
    temp_max DOUBLE,
    temp_min DOUBLE,
    rainfall_mm DOUBLE,
    humidity_pct DOUBLE,
    solar_radiation DOUBLE,
    heat_stress_flag BOOLEAN DEFAULT FALSE,
    source_name VARCHAR NOT NULL,
    ingested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(region_id, observation_date, source_name)
);

-- Crop Production Statistics (APY)
CREATE TABLE IF NOT EXISTS crop_production (
    id VARCHAR PRIMARY KEY,
    crop_year VARCHAR NOT NULL,
    state VARCHAR NOT NULL,
    district VARCHAR,
    season VARCHAR,
    sown_area_hectares DOUBLE,
    production_tonnes DOUBLE,
    yield_kg_per_hectare DOUBLE,
    estimate_type VARCHAR DEFAULT 'FINAL',
    published_at DATE,
    source_name VARCHAR NOT NULL,
    ingested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Export Statistics (Spices Board)
CREATE TABLE IF NOT EXISTS export_statistics (
    id VARCHAR PRIMARY KEY,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    commodity VARCHAR DEFAULT 'Jeera',
    export_quantity_tonnes DOUBLE NOT NULL,
    export_value_crores DOUBLE NOT NULL,
    unit_value_inr_per_kg DOUBLE,
    destination_country VARCHAR,
    source_name VARCHAR NOT NULL,
    ingested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Data Quality Events
CREATE TABLE IF NOT EXISTS data_quality_events (
    id VARCHAR PRIMARY KEY,
    event_timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dataset_name VARCHAR NOT NULL,
    check_type VARCHAR NOT NULL,
    status VARCHAR NOT NULL, -- PASSED, WARNING, FAILED
    details VARCHAR,
    records_impacted INT DEFAULT 0
);

-- Source Sync History
CREATE TABLE IF NOT EXISTS source_sync_history (
    id VARCHAR PRIMARY KEY,
    source_name VARCHAR NOT NULL,
    sync_started_at TIMESTAMP NOT NULL,
    sync_completed_at TIMESTAMP,
    status VARCHAR NOT NULL, -- SUCCESS, PARTIAL, FAILED
    records_added INT DEFAULT 0,
    records_updated INT DEFAULT 0,
    error_message VARCHAR,
    freshness_timestamp TIMESTAMP
);

-- Model Registry
CREATE TABLE IF NOT EXISTS model_registry (
    model_id VARCHAR PRIMARY KEY,
    algorithm VARCHAR NOT NULL,
    version VARCHAR NOT NULL,
    trained_at TIMESTAMP NOT NULL,
    training_dataset_hash VARCHAR,
    feature_config_hash VARCHAR,
    hyperparameters_json VARCHAR,
    validation_metrics_json VARCHAR,
    test_metrics_json VARCHAR,
    artifact_path VARCHAR,
    training_duration_seconds DOUBLE,
    status VARCHAR DEFAULT 'CANDIDATE', -- CANDIDATE, VALIDATED, ACTIVE, ARCHIVED
    promoted_at TIMESTAMP,
    notes VARCHAR
);

-- Model Training Runs
CREATE TABLE IF NOT EXISTS model_training_runs (
    run_id VARCHAR PRIMARY KEY,
    started_at TIMESTAMP NOT NULL,
    completed_at TIMESTAMP,
    algorithm VARCHAR NOT NULL,
    status VARCHAR NOT NULL, -- RUNNING, COMPLETED, FAILED, CANCELLED
    train_start_date DATE,
    train_end_date DATE,
    optuna_trials INT,
    best_val_score DOUBLE,
    log_output VARCHAR
);

-- Backtest Runs
CREATE TABLE IF NOT EXISTS backtest_runs (
    run_id VARCHAR PRIMARY KEY,
    model_id VARCHAR NOT NULL,
    executed_at TIMESTAMP NOT NULL,
    validation_method VARCHAR NOT NULL, -- WALK_FORWARD, ROLLING_WINDOW
    start_origin DATE NOT NULL,
    end_origin DATE NOT NULL,
    step_days INT DEFAULT 7,
    overall_mae DOUBLE,
    overall_rmse DOUBLE,
    overall_mape DOUBLE,
    directional_accuracy DOUBLE,
    coverage_80pct DOUBLE,
    metrics_by_horizon_json VARCHAR,
    metrics_by_season_json VARCHAR
);

-- Backtest Predictions
CREATE TABLE IF NOT EXISTS backtest_predictions (
    id VARCHAR PRIMARY KEY,
    run_id VARCHAR NOT NULL,
    model_id VARCHAR NOT NULL,
    forecast_origin DATE NOT NULL,
    target_date DATE NOT NULL,
    horizon_days INT NOT NULL,
    predicted_price DOUBLE NOT NULL,
    actual_price DOUBLE,
    p10 DOUBLE,
    p50 DOUBLE,
    p90 DOUBLE,
    residual DOUBLE
);

-- Forecast Runs
CREATE TABLE IF NOT EXISTS forecast_runs (
    run_id VARCHAR PRIMARY KEY,
    model_id VARCHAR NOT NULL,
    generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    forecast_origin DATE NOT NULL,
    target_market VARCHAR NOT NULL,
    ensemble_weights_json VARCHAR,
    status VARCHAR DEFAULT 'ACTIVE'
);

-- Forecast Values
CREATE TABLE IF NOT EXISTS forecast_values (
    id VARCHAR PRIMARY KEY,
    forecast_run_id VARCHAR NOT NULL,
    target_date DATE NOT NULL,
    horizon_days INT NOT NULL,
    predicted_price DOUBLE NOT NULL,
    p10 DOUBLE NOT NULL,
    p50 DOUBLE NOT NULL,
    p90 DOUBLE NOT NULL,
    expected_pct_change DOUBLE NOT NULL,
    expected_direction VARCHAR NOT NULL, -- INCREASE, DECREASE, STABLE
    model_id VARCHAR NOT NULL
);

-- Forecast Scenarios
CREATE TABLE IF NOT EXISTS forecast_scenarios (
    id VARCHAR PRIMARY KEY,
    forecast_run_id VARCHAR NOT NULL,
    scenario_name VARCHAR NOT NULL, -- BASE, HIGH_SUPPLY, LOW_SUPPLY, ADVERSE_WEATHER, STRONG_EXPORT
    target_date DATE NOT NULL,
    horizon_days INT NOT NULL,
    scenario_price DOUBLE NOT NULL,
    delta_from_base DOUBLE NOT NULL,
    assumptions_json VARCHAR
);
"""


class DatabaseManager:
    def __init__(self, db_path: str = "database/jeeraquant.duckdb"):
        self.db_path = db_path
        os.makedirs(os.path.dirname(os.path.abspath(db_path)), exist_ok=True)
        self._init_db()

    def get_connection(self):
        return duckdb.connect(self.db_path)

    def _init_db(self):
        con = self.get_connection()
        try:
            con.execute(SCHEMA_SQL)
            self._seed_default_metadata(con)
        finally:
            con.close()

    def _seed_default_metadata(self, con):
        # Seed Markets
        markets_seed = [
            ("unjha", "Unjha", "Gujarat", "GJ", "Mehsana", True, "APMC Mandi", 23.8042, 72.3965),
            ("rajkot", "Rajkot", "Gujarat", "GJ", "Rajkot", False, "APMC Mandi", 22.3039, 70.8022),
            ("gondal", "Gondal", "Gujarat", "GJ", "Rajkot", False, "APMC Mandi", 21.9619, 70.7923),
            ("jodhpur", "Jodhpur", "Rajasthan", "RJ", "Jodhpur", False, "APMC Mandi", 26.2389, 73.0243),
            ("nagaur", "Nagaur", "Rajasthan", "RJ", "Nagaur", False, "APMC Mandi", 27.1983, 73.7493),
            ("merta_city", "Merta City", "Rajasthan", "RJ", "Nagaur", False, "APMC Mandi", 26.6500, 74.0300),
        ]
        for m in markets_seed:
            con.execute("""
                INSERT OR IGNORE INTO markets (market_id, name, state, state_code, district, is_primary_benchmark, market_type, latitude, longitude)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, m)

        # Seed Commodity
        con.execute("""
            INSERT OR IGNORE INTO commodities (commodity_id, name, category, standard_unit, currency)
            VALUES ('jeera', 'Cummin Seed (Jeera)', 'Spices', 'quintal', 'INR')
        """)

    def execute_query(self, query: str, params: tuple = None) -> List[tuple]:
        con = self.get_connection()
        try:
            if params:
                return con.execute(query, params).fetchall()
            return con.execute(query).fetchall()
        finally:
            con.close()

    def query_df(self, query: str, params: tuple = None):
        con = self.get_connection()
        try:
            if params:
                return con.execute(query, params).fetchdf()
            return con.execute(query).fetchdf()
        finally:
            con.close()


# Singleton instance
db_manager = DatabaseManager()
