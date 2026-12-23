# DATA_DICTIONARY.md — Analytical Database Schema

This data dictionary documents every analytical table, primary key, column definition, data type, unit of measurement, and provenance rule stored within the local **DuckDB** database (`database/jeeraquant.duckdb`) and mirrored in Apache Parquet files.

---

## 1. Dimensional Tables

### `markets`
Contains master metadata and geospatial coordinates for Indian cumin mandis and delivery centers.
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `market_id` | VARCHAR | PRIMARY KEY | Unique lowercase slug (e.g., `unjha`, `rajkot`, `jodhpur`) |
| `name` | VARCHAR | NOT NULL | Official market name (e.g., "Unjha Mandi") |
| `state` | VARCHAR | NOT NULL | State name ("Gujarat" or "Rajasthan") |
| `state_code` | VARCHAR | NULL | Official two-letter state code (`GJ`, `RJ`) |
| `district` | VARCHAR | NOT NULL | District administrative name |
| `is_primary_benchmark`| BOOLEAN | DEFAULT FALSE | Flag indicating if mandi is the national benchmark (Unjha) |
| `market_type` | VARCHAR | NULL | Trading tier (`PRIMARY_TERMINAL`, `REGIONAL_ASSEMBLY`) |
| `latitude` | DOUBLE | NULL | Decimal latitude coordinate (e.g. `23.8042`) |
| `longitude` | DOUBLE | NULL | Decimal longitude coordinate (e.g. `72.3928`) |

### `commodities`
Master commodity definitions ensuring strict isolation of Cumin from other spices.
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `commodity_id` | VARCHAR | PRIMARY KEY | Canonical slug (`jeera`) |
| `common_name` | VARCHAR | NOT NULL | Common trade name ("Cumin Seed / Jeera") |
| `scientific_name` | VARCHAR | NULL | Botanical name ("Cuminum cyminum") |
| `hs_code` | VARCHAR | NULL | Harmonized System trade tariff code (`090931`) |
| `standard_unit` | VARCHAR | DEFAULT 'quintal' | Benchmark analytical unit (`quintal` = 100 kg) |

---

## 2. Market Prices & Derivatives Tables

### `mandi_prices`
Daily spot market price observations across all tracked mandis.
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | VARCHAR | PRIMARY KEY | Deterministic hash: `MD5(market_id + commodity_id + trade_date)` |
| `market_id` | VARCHAR | FK (`markets.market_id`) | Mandi identifier |
| `commodity_id` | VARCHAR | FK (`commodities.commodity_id`) | Commodity identifier (`jeera`) |
| `variety` | VARCHAR | NULL | Normalized variety (`General`, `Machine Cleaned`, `Medium`) |
| `grade` | VARCHAR | NULL | Quality grade (`FAQ`, `Premium`) |
| `trade_date` | DATE | NOT NULL | Date of mandi market session |
| `min_price` | DOUBLE | NULL | Minimum recorded spot price in session (₹/quintal) |
| `max_price` | DOUBLE | NULL | Maximum recorded spot price in session (₹/quintal) |
| `modal_price` | DOUBLE | NOT NULL | Volume-weighted most common traded price (₹/quintal) |
| `arrival_quantity`| DOUBLE | DEFAULT 0.0 | Daily physical arrivals traded in mandi (quintals) |
| `arrival_unit` | VARCHAR | DEFAULT 'quintal' | Arrival quantity unit |
| `source_name` | VARCHAR | NOT NULL | Origin connector (`AGMARKNET`, `DATAGOV`) |
| `source_record_id`| VARCHAR | NULL | Upstream provider row identifier |
| `ingested_at` | TIMESTAMP | DEFAULT CURRENT | System ingestion timestamp |

### `futures_daily_prices`
NCDEX futures daily Bhavcopy price, volume, and open interest settlements.
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | VARCHAR | PRIMARY KEY | Deterministic hash: `MD5(contract_symbol + trade_date)` |
| `contract_symbol` | VARCHAR | NOT NULL | NCDEX contract symbol (e.g., `JEERAUNJHA20231020`) |
| `trade_date` | DATE | NOT NULL | Trading session date |
| `expiry_date` | DATE | NOT NULL | Contract settlement expiration date |
| `open_price` | DOUBLE | NULL | Opening traded price (₹/quintal) |
| `high_price` | DOUBLE | NULL | Session high price (₹/quintal) |
| `low_price` | DOUBLE | NULL | Session low price (₹/quintal) |
| `settlement_price`| DOUBLE | NOT NULL | Daily official settlement price (₹/quintal) |
| `volume` | DOUBLE | DEFAULT 0.0 | Traded volume (number of contracts or tonnes) |
| `open_interest` | DOUBLE | DEFAULT 0.0 | Outstanding open interest (number of contracts) |
| `is_continuous_front`| BOOLEAN | DEFAULT FALSE | Flag indicating if this was the front-month contract |

---

## 3. Weather & Macro Tables

### `weather_daily`
Daily satellite agroclimatology observations.
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | VARCHAR | PRIMARY KEY | Deterministic hash: `MD5(region_id + observation_date)` |
| `region_id` | VARCHAR | NOT NULL | Agricultural region (`gujarat_north`, `rajasthan_west`) |
| `observation_date`| DATE | NOT NULL | Calendar date of weather observation |
| `temp_max` | DOUBLE | NOT NULL | Maximum 2-meter air temperature (°C) |
| `temp_min` | DOUBLE | NOT NULL | Minimum 2-meter air temperature (°C) |
| `temp_mean` | DOUBLE | NOT NULL | Mean daily temperature (°C) |
| `rainfall_mm` | DOUBLE | NOT NULL | Daily cumulative rainfall / precipitation (mm) |
| `relative_humidity`| DOUBLE | NULL | Relative humidity percentage (%) |
| `solar_radiation` | DOUBLE | NULL | Solar insolation flux ($MJ/m^2/day$) |
| `heat_stress_flag`| BOOLEAN | DEFAULT FALSE | Flag set if `temp_max > 36.0°C` during seed filling |
| `source_name` | VARCHAR | NOT NULL | Provider (`NASA_POWER`, `OPEN_METEO`) |

### `crop_production`
Directorate of Economics & Statistics (DES) agricultural statistics.
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | VARCHAR | PRIMARY KEY | Deterministic hash: `MD5(state + crop_year + season)` |
| `state` | VARCHAR | NOT NULL | State name ("Gujarat", "Rajasthan") |
| `district` | VARCHAR | NULL | District name (if reported at district level) |
| `crop_year` | VARCHAR | NOT NULL | Agricultural fiscal year (e.g. `2023-24`) |
| `season` | VARCHAR | NOT NULL | Crop season (`RABI`) |
| `sown_area_hectares`| DOUBLE | NOT NULL | Total sown area (hectares) |
| `production_tonnes` | DOUBLE | NOT NULL | Estimated production (Metric Tonnes) |
| `yield_kg_per_hectare`| DOUBLE | NOT NULL | Productivity yield (kg / hectare) |
| `estimate_type` | VARCHAR | NOT NULL | Quality status (`ADVANCE`, `PROVISIONAL`, `FINAL`) |
| `published_at` | DATE | NOT NULL | Official public release date |

### `export_statistics`
Spices Board India monthly and quarterly export releases.
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | VARCHAR | PRIMARY KEY | Deterministic hash |
| `period_start` | DATE | NOT NULL | Reporting period start date |
| `period_end` | DATE | NOT NULL | Reporting period end date |
| `export_quantity_tonnes` | DOUBLE | NOT NULL | Cumin export volume (Metric Tonnes) |
| `export_value_crores_inr` | DOUBLE | NOT NULL | Export value realization (₹ Crores) |
| `published_at` | DATE | NOT NULL | Actual publication date of statistics |

---

## 4. Machine Learning & Forecasting Tables

### `model_registry`
Auditable registry of all trained model estimators and checkpoints.
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `model_id` | VARCHAR | PRIMARY KEY | Unique model ID (e.g. `LGBM_unjha_20261012`) |
| `algorithm` | VARCHAR | NOT NULL | Estimator (`LIGHTGBM`, `CATBOOST`, `SARIMAX`, `TFT`) |
| `version` | VARCHAR | NOT NULL | Semantic version string (`1.0.0`) |
| `trained_at` | TIMESTAMP | NOT NULL | Timestamp when model training finished |
| `status` | VARCHAR | DEFAULT 'CANDIDATE' | State (`CANDIDATE`, `VALIDATED`, `ACTIVE`, `ARCHIVED`) |
| `validation_metrics_json` | VARCHAR | NULL | JSON dictionary of walk-forward validation scores |
| `hyperparameters_json` | VARCHAR | NULL | JSON dictionary of tuned hyperparameter values |
| `artifact_path` | VARCHAR | NOT NULL | Relative path to serialized checkpoint file |
| `training_duration_seconds` | DOUBLE | NOT NULL | Training execution time in seconds |

### `backtest_runs`
Chronological walk-forward model evaluation runs.
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `run_id` | VARCHAR | PRIMARY KEY | Unique backtest ID |
| `model_id` | VARCHAR | FK (`model_registry.model_id`) | Evaluated model ID |
| `validation_method` | VARCHAR | NOT NULL | Protocol (`WALK_FORWARD_EXPANDING`) |
| `start_origin` | DATE | NOT NULL | Earliest simulated forecast date |
| `end_origin` | DATE | NOT NULL | Latest simulated forecast date |
| `overall_mae` | DOUBLE | NOT NULL | Mean Absolute Error across all origins (₹/quintal) |
| `overall_rmse` | DOUBLE | NOT NULL | Root Mean Squared Error (₹/quintal) |
| `overall_mape` | DOUBLE | NOT NULL | Symmetric Mean Absolute % Error (%) |
| `directional_accuracy` | DOUBLE | NOT NULL | Percentage of correct price direction calls (%) |
| `coverage_80pct` | DOUBLE | NOT NULL | Empirical coverage of [P10, P90] intervals (%) |
| `metrics_by_horizon_json` | VARCHAR | NULL | JSON breakdown for 7d, 15d, 30d, 60d, 90d |
| `metrics_by_season_json` | VARCHAR | NULL | JSON breakdown by agricultural season |

### `forecast_runs` & `forecast_values`
Active multi-horizon predictions and scenarios.
| Table | Column | Type | Description |
| :--- | :--- | :--- | :--- |
| `forecast_runs` | `run_id` | VARCHAR (PK) | Unique forecast execution ID |
| `forecast_runs` | `forecast_origin` | DATE | Origin date $T$ when forecast was generated |
| `forecast_runs` | `target_market` | VARCHAR | Target mandi (`unjha`) |
| `forecast_values` | `horizon_days` | INT | Horizon step ($7, 15, 30, 60, 90$) |
| `forecast_values` | `predicted_price` | DOUBLE | Point forecast modal price (₹/quintal) |
| `forecast_values` | `p10` | DOUBLE | Lower 10th percentile bound (₹/quintal) |
| `forecast_values` | `p90` | DOUBLE | Upper 90th percentile bound (₹/quintal) |
| `forecast_values` | `expected_direction` | VARCHAR | Directional call (`INCREASE`, `DECREASE`, `STABLE`) |
