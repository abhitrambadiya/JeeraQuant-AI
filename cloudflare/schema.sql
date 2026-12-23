-- JeeraQuant AI — Cloudflare D1 (SQLite) schema

CREATE TABLE IF NOT EXISTS markets (
  market_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  state TEXT NOT NULL,
  state_code TEXT,
  district TEXT,
  is_primary_benchmark INTEGER DEFAULT 0,
  market_type TEXT,
  latitude REAL,
  longitude REAL
);

CREATE TABLE IF NOT EXISTS mandi_prices (
  id TEXT PRIMARY KEY,
  market_id TEXT NOT NULL,
  commodity_id TEXT DEFAULT 'jeera',
  trade_date TEXT NOT NULL,
  modal_price REAL NOT NULL,
  min_price REAL,
  max_price REAL,
  arrival_quantity REAL DEFAULT 0,
  arrival_unit TEXT DEFAULT 'quintal',
  source_name TEXT,
  source_record_id TEXT,
  quality_status TEXT DEFAULT 'VERIFIED',
  is_interpolated INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_mandi_prices_market_date ON mandi_prices (market_id, trade_date);

CREATE TABLE IF NOT EXISTS futures_daily_prices (
  id TEXT PRIMARY KEY,
  contract_symbol TEXT NOT NULL,
  trade_date TEXT NOT NULL,
  open_price REAL,
  high_price REAL,
  low_price REAL,
  close_price REAL,
  settlement_price REAL,
  volume INTEGER,
  open_interest INTEGER,
  value REAL,
  source_name TEXT
);
CREATE INDEX IF NOT EXISTS idx_futures_trade_date ON futures_daily_prices (trade_date);

CREATE TABLE IF NOT EXISTS weather_daily (
  id TEXT PRIMARY KEY,
  region_id TEXT NOT NULL,
  observation_date TEXT NOT NULL,
  temp_mean REAL,
  temp_max REAL,
  temp_min REAL,
  rainfall_mm REAL DEFAULT 0,
  humidity_pct REAL,
  solar_radiation REAL,
  heat_stress_flag INTEGER DEFAULT 0,
  source_name TEXT
);
CREATE INDEX IF NOT EXISTS idx_weather_source_date ON weather_daily (source_name, observation_date);

CREATE TABLE IF NOT EXISTS export_statistics (
  id TEXT PRIMARY KEY,
  period_start TEXT,
  period_end TEXT,
  export_quantity_tonnes REAL,
  export_value_crores REAL,
  source_name TEXT
);

CREATE TABLE IF NOT EXISTS crop_production (
  id TEXT PRIMARY KEY,
  crop_year TEXT,
  state TEXT,
  district TEXT,
  sown_area_hectares REAL,
  production_tonnes REAL,
  yield_kg_per_hectare REAL,
  source_name TEXT
);

CREATE TABLE IF NOT EXISTS model_registry (
  model_id TEXT PRIMARY KEY,
  algorithm TEXT NOT NULL,
  version TEXT DEFAULT '1.0.0',
  trained_at TEXT,
  training_dataset_hash TEXT,
  hyperparameters_json TEXT,
  validation_metrics_json TEXT,
  artifact_path TEXT,
  training_duration_seconds REAL DEFAULT 0,
  status TEXT DEFAULT 'ACTIVE',
  promoted_at TEXT
);

CREATE TABLE IF NOT EXISTS forecast_runs (
  run_id TEXT PRIMARY KEY,
  model_id TEXT,
  generated_at TEXT,
  forecast_origin TEXT NOT NULL,
  target_market TEXT NOT NULL,
  ensemble_weights_json TEXT,
  status TEXT DEFAULT 'ACTIVE'
);

CREATE TABLE IF NOT EXISTS forecast_values (
  id TEXT PRIMARY KEY,
  forecast_run_id TEXT NOT NULL,
  target_date TEXT NOT NULL,
  horizon_days INTEGER NOT NULL,
  predicted_price REAL NOT NULL,
  p10 REAL,
  p50 REAL,
  p90 REAL,
  expected_pct_change REAL,
  expected_direction TEXT,
  model_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_forecast_values_run ON forecast_values (forecast_run_id, horizon_days);

CREATE TABLE IF NOT EXISTS forecast_scenarios (
  id TEXT PRIMARY KEY,
  forecast_run_id TEXT NOT NULL,
  scenario_name TEXT NOT NULL,
  target_date TEXT NOT NULL,
  horizon_days INTEGER NOT NULL,
  scenario_price REAL NOT NULL,
  delta_from_base REAL,
  assumptions_json TEXT
);

CREATE TABLE IF NOT EXISTS backtest_runs (
  run_id TEXT PRIMARY KEY,
  model_id TEXT,
  validation_method TEXT,
  start_origin TEXT,
  end_origin TEXT,
  overall_mae REAL,
  overall_rmse REAL,
  overall_mape REAL,
  directional_accuracy REAL,
  coverage_80pct REAL,
  metrics_by_horizon_json TEXT,
  metrics_by_season_json TEXT,
  executed_at TEXT
);

CREATE TABLE IF NOT EXISTS backtest_predictions (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  forecast_origin TEXT,
  horizon_days INTEGER,
  target_date TEXT,
  actual_price REAL,
  predicted_price REAL,
  p10 REAL,
  p90 REAL,
  residual REAL
);
CREATE INDEX IF NOT EXISTS idx_bt_preds_run ON backtest_predictions (run_id, forecast_origin, horizon_days);

CREATE TABLE IF NOT EXISTS source_sync_history (
  id TEXT PRIMARY KEY,
  source_name TEXT NOT NULL,
  sync_started_at TEXT NOT NULL,
  sync_completed_at TEXT,
  status TEXT NOT NULL,
  records_added INTEGER DEFAULT 0,
  records_updated INTEGER DEFAULT 0,
  error_message TEXT,
  freshness_timestamp TEXT
);
