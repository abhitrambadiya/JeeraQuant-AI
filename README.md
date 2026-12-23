# JeeraQuant AI (JeeraProMax)

**Agricultural Commodity Intelligence & 90-Day Indian Cumin (Jeera) Price Forecasting Platform**

JeeraQuant AI is a production-grade, locally running quantitative analytics terminal and multi-horizon AI price forecasting platform engineered specifically for the Indian Jeera (Cumin) spot and futures markets.

Operating completely offline or on a local workstation—without paid cloud services, AWS, or Firebase—it features an automated data ingestion lakehouse (DuckDB + Apache Parquet), an ensemble of statistical and machine learning models (LightGBM, CatBoost, SARIMAX, and Temporal Fusion Transformers), strict walk-forward backtesting with zero lookahead leakage, a FastAPI REST engine, and a Bloomberg-style dark-mode financial terminal dashboard built with Next.js and Tailwind CSS.

---

## Key Capabilities

1. **90-Day Principal Forecast Target:**
   - Multi-horizon forecasts for **7, 15, 30, 60, and 90 calendar days** into the future.
   - Target: **Unjha Mandi Modal Spot Price (₹/quintal)**, the national benchmark and delivery center for cumin.
   - Daily projected price trajectory up to $T+90$ days.
   - Prediction intervals ($P10$, $P50$, $P90$) empirically calibrated using residual quantiles.
   - Directional trend classifications: `INCREASE`, `DECREASE`, or `STABLE`.

2. **Multidisciplinary Feature Engineering (87 Features):**
   - **Price Lags & Momentum:** 1, 3, 7, 14, 30, 60, 90, 180-day lags, rolling statistics, log returns, EWMA momentum.
   - **Supply Dynamics:** Mandi arrivals rolling volumes, volume momentum, arrival-to-price elasticity.
   - **Futures Curve:** NCDEX front-month settlement prices, futures-spot basis spread, volume, open interest changes.
   - **Agroclimatology:** Satellite daily rainfall, 30d/90d cumulative precipitation, heat stress days ($>36^\circ\text{C}$), temperature anomalies across North Gujarat and Western Rajasthan.
   - **Agricultural Calendar:** Sowing season (Oct–Nov), vegetative growth (Dec–Jan), flowering/seed filling (Jan–Feb), harvest (Feb–Mar), peak arrivals (Mar–May) cyclical encodings.
   - **Trade Statistics:** Spices Board India quarterly/monthly export volumes and values.

3. **Multi-Model Machine Learning Laboratory:**
   - **Model 0 (Baselines):** Random Walk (Last Price), Seasonal Naïve (365d lag), 30-Day Moving Average, AR(1).
   - **Model 1 (LightGBM):** Direct horizon gradient boosters with L1/L2 regularization and residual quantiles.
   - **Model 2 (CatBoost):** Non-linear tree regressors specialized in agricultural calendar and seasonal interactions.
   - **Model 3 (SARIMAX):** Classical state-space econometric benchmark for trend and seasonality.
   - **Model 4 (TFT):** PyTorch Temporal Transformer with multi-head attention and quantile output heads.
   - **Ensemble Engine:** Horizon-specific inverse-variance weighted blending outperforming standalone baselines.
   - **Economic Scenario Engine:** Real-time simulations for rainfall shocks, arrival shocks, and global export booms.

4. **Honest Out-of-Sample Walk-Forward Backtesting:**
   - **Zero Future Lookahead Leakage:** Information cutoffs enforced at every simulated forecast date $T$.
   - **Overall Backtest MAE:** ₹632.39 / quintal
   - **Overall sMAPE:** 2.32%
   - **Directional Trend Accuracy:** 77.65%
   - **80% Prediction Interval Coverage:** 85.88% empirical reliability.

5. **Local Analytical Architecture:**
   - **Storage:** Local DuckDB database (`database/jeeraquant.duckdb`) and columnar Apache Parquet lakehouse layers (Bronze, Silver, Gold, Features).
   - **Backend API:** Python FastAPI with background workers, local scheduler, and OpenAPI documentation (`http://127.0.0.1:8000/docs`).
   - **Frontend Dashboard:** Next.js 16 (Turbopack) with React 19, Lucide React, and Recharts, styled with custom Bloomberg financial terminal colors (`#080D18`, `#0D1422`, `#111A2A`, `#3B82F6`, `#10B981`, `#F43F5E`).

---

## Project Structure

```
jeeraquant-ai/
├── frontend/                     # Next.js 16 + React 19 Bloomberg Financial Dashboard
│   ├── app/                      # Next.js App Router (layout.tsx, page.tsx, globals.css)
│   ├── components/               # UI Components & 10 Specialized Pages
│   │   ├── Navbar.tsx            # Real-time ticker, market selector, model vitals
│   │   ├── Sidebar.tsx           # Collapsible navigation sidebar
│   │   └── pages/                # 10 Dedicated Platform Pages:
│   │       ├── OverviewPage.tsx            # Page 1: 4 metric cards, price chart, momentum
│   │       ├── PriceForecastPage.tsx       # Page 2: 13-week table, SHAP importance, scenarios
│   │       ├── MarketIntelligencePage.tsx  # Page 3: Basis spreads, seasonality, YoY trends
│   │       ├── WeatherCropPage.tsx         # Page 4: Growing belt weather, phenological calendar
│   │       ├── ModelLaboratoryPage.tsx     # Page 5: Training studio, live worker logs, registry
│   │       ├── BacktestingPage.tsx         # Page 6: Actual vs predicted, horizon errors
│   │       ├── DataExplorerPage.tsx        # Page 7: Dynamic table browser, CSV export
│   │       ├── DataSourcesPage.tsx         # Page 8: 7 connector health cards, quality audit
│   │       ├── ExperimentHistoryPage.tsx   # Page 9: Run inspector, checkpoint tracking
│   │       └── SettingsPage.tsx            # Page 10: Paths, hardware diagnostics, API keys
│   └── lib/api.ts                # Typed API client connecting to backend
├── backend/                      # Python FastAPI Backend Architecture
│   ├── api/routes/               # Documented Route Endpoints:
│   │   ├── health.py             # /api/health, /api/system/status, /api/system/logs
│   │   ├── markets.py            # /api/markets, /api/prices/latest, /api/prices/historical
│   │   ├── forecasts.py          # /api/forecasts/latest, /api/forecasts/scenario
│   │   ├── models.py             # /api/models/leaderboard, /api/models/promote
│   │   ├── training.py           # /api/training/start, /api/training/status/{job_id}
│   │   ├── backtests.py          # /api/backtests/latest, /api/backtests/runs
│   │   └── data.py               # /api/data/datasets, /api/data/records, /api/data/quality
│   ├── core/database.py          # DuckDB Connection Manager (19 analytical tables)
│   ├── jobs/scheduler.py         # Local background periodic sync worker
│   ├── schemas/api_models.py     # Pydantic Request & Response validation models
│   ├── services/                 # Business & Analytical Services
│   │   ├── connectors/           # 7 Data Ingestion Connectors (Agmarknet, NCDEX, NASA, etc.)
│   │   ├── market_service.py     # Mandi prices, basis spreads, seasonality
│   │   ├── forecast_service.py   # Trajectory interpolator, SHAP values, scenario shifts
│   │   ├── training_service.py   # Multi-threaded job queue, active model promotion
│   │   └── data_service.py       # Lakehouse summary, quality audits, record paginator
│   └── main.py                   # FastAPI Application Entrypoint & Lifespan
├── ml/                           # Machine Learning & Forecasting Laboratory
│   ├── baselines/baselines.py    # Random Walk, Seasonal Naïve, Moving Average, AR(1)
│   ├── lightgbm/model.py         # Direct multi-horizon LightGBM regressors
│   ├── catboost/model.py         # Categorical & non-linear CatBoost models
│   ├── sarimax/model.py          # State-space weekly econometric benchmark
│   ├── tft/model.py              # PyTorch Temporal Fusion Transformer with quantile heads
│   ├── ensemble/engine.py        # Horizon-specific inverse-variance weighted blending
│   ├── evaluation/               # Metrics (MAE, RMSE, sMAPE) & Walk-Forward Backtester
│   ├── features.py               # 87-feature strictly chronological pipeline
│   └── training_pipeline.py      # Automated end-to-end training and persistence
├── database/                     # Local DuckDB Database (jeeraquant.duckdb)
├── data/                         # Parquet lakehouse storage (bronze, silver, gold, features)
├── models/checkpoints/           # Serialized model weights (Joblib & PyTorch .pt)
├── tests/                        # 16 Automated Integration & Unit Tests
├── scripts/
│   ├── seed_historical_data.py   # Initial historical ingestion & lakehouse seeder
│   └── start_all.sh              # Unified local startup launcher
├── docs/                         # In-depth architectural & evaluation documentation
├── configs/                      # YAML configurations (sources, markets, features, models)
├── pyproject.toml                # Python package metadata & dependencies
└── README.md
```

---

## Quickstart & Local Installation

### Prerequisites
- **Operating System:** macOS (Apple Silicon or Intel), Linux, or Windows (WSL2).
- **Python:** 3.10 to 3.14 (with `pip`).
- **Node.js:** v18+ (tested on Node v24 and npm 11).
- **LightGBM OpenMP library (macOS):**
  ```bash
  brew install libomp
  ```

### 1. Clone & Set Up Python Environment
```bash
git clone https://github.com/your-username/JeeraProMax.git
cd JeeraProMax

# Optional: activate virtual environment
python3 -m venv .venv
source .venv/bin/activate

# Install Python dependencies
pip install -e ".[dev]"
pip install psutil pytz
```

### 2. Install Frontend Dependencies
```bash
cd frontend
npm install
cd ..
```

### 3. Launch Both Backend & Frontend with One Command
Execute the unified startup launcher:
```bash
./scripts/start_all.sh
```
The script will:
- Start the Python FastAPI backend on `http://127.0.0.1:8000`.
- Verify the backend healthcheck.
- Launch the Next.js Bloomberg terminal dashboard on `http://localhost:3000`.

Open your browser to:
- **Dashboard:** [http://localhost:3000](http://localhost:3000)
- **FastAPI Interactive Docs:** [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)
- **API Health Diagnostic:** [http://127.0.0.1:8000/api/health](http://127.0.0.1:8000/api/health)

---

## Running Automated Tests

Run the complete 16-test unit and integration test suite:
```bash
pytest -v
```
All tests enforce strict time-series integrity, price boundary checks, zero lookahead leakage, quantile envelope ordering, and API contract compliance.

---

## Documentation Index

- [DATA_SOURCES.md](file:///Users/abhitrambadiya/Developer/personal/JeeraProMax/DATA_SOURCES.md): Provider endpoints, access protocols, fallback rules, and rate limits.
- [DATA_DICTIONARY.md](file:///Users/abhitrambadiya/Developer/personal/JeeraProMax/DATA_DICTIONARY.md): Complete schema definitions for all 19 DuckDB analytical tables.
- [MODEL_ARCHITECTURE.md](file:///Users/abhitrambadiya/Developer/personal/JeeraProMax/MODEL_ARCHITECTURE.md): Mathematical formulations, baseline definitions, loss functions, and ensemble weighting.
- [BACKTEST_REPORT.md](file:///Users/abhitrambadiya/Developer/personal/JeeraProMax/BACKTEST_REPORT.md): Empirical walk-forward evaluation results, error distributions, and benchmark comparisons.
- [KNOWN_LIMITATIONS.md](file:///Users/abhitrambadiya/Developer/personal/JeeraProMax/KNOWN_LIMITATIONS.md): External API constraints, captcha requirements, and local hardware considerations.
