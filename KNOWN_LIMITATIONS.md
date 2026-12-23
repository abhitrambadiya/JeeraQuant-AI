# KNOWN_LIMITATIONS.md — Operational Caveats & Data Constraints

In accordance with quantitative commodity modeling best practices, this document transparently records the external data constraints, sampling limits, and operational caveats of the **JeeraQuant AI** local platform.

---

## 1. External Data Ingestion & API Limitations

### AGMARKNET Automated Scraping & Session Tokens
- **Constraint:** In recent updates, the official Agmarknet portal (`agmarknet.gov.in`) migrated to a React Single Page Application (SPA) utilizing dynamic session captcha verification and stateful API tokens.
- **Impact:** Automated headless HTTP GET requests may experience intermittent rate limiting or access challenges without an interactive browser session.
- **Mitigation:** The connector captures structured diagnostics in `source_sync_history` and offers an offline validated CSV/Excel import workflow (`LocalFileImporter`). Fabricated prices are never substituted.

### NCDEX Futures Real-Time Streaming vs Daily Bhavcopy
- **Constraint:** Proprietary real-time tick-by-tick market feeds from the National Commodity & Derivatives Exchange (NCDEX) require paid institutional exchange licenses.
- **Handling:** JeeraQuant AI ingests official end-of-day NCDEX Bhavcopy settlement reports. Live prices are marked by date and clearly distinguished from intra-day streaming ticks.

### Spices Board India & APY Publication Lag
- **Constraint:** Official cumin export releases from the Spices Board and crop production surveys from DES Agri are published on quarterly and annual release schedules with typical lags of 30 to 90 days.
- **Handling:** Historical backtests strictly enforce information cutoff timestamps (`published_at`) to ensure no future crop or export numbers leak into earlier simulated forecast origins.

### Global Cumin Competitor Supply Data (Turkey, Syria, Iran)
- **Constraint:** While India accounts for approximately 70% of global cumin production, international competing production in Syria, Turkey, and Iran impacts export demand. Machine-readable daily reporting from these regions is unavailable through public APIs.
- **Handling:** Global supply dynamics are proxied through domestic export volume trends, export unit value realizations, and simulated custom export shock scenarios.

---

## 2. Meteorological Forecasting Limits beyond 14 Days

- **Constraint:** Numerical Weather Prediction (NWP) models (such as ECMWF and GFS accessed via Open-Meteo) lose deterministic forecast skill beyond 10 to 14 days.
- **Handling:** Weather features for days 15 through 90 are constructed using historical seasonal climatology (30-year normal distributions) and scenario shocks, rather than claiming to forecast precise rainfall on day $T+75$.

---

## 3. Local Hardware & Workstation Execution

- **System Requirements:** Designed for local developer workstations (macOS Apple Silicon or Intel, Linux, Windows WSL2).
- **Background Scheduling:** Scheduled automated ingestion jobs (`LocalScheduler`) execute in a lightweight daemon thread while the local computer is powered on. Automated jobs do not execute when the host machine is suspended or switched off.
- **Hardware Acceleration:** PyTorch TFT training automatically utilizes Apple Silicon MPS or CUDA when detected, and gracefully falls back to multi-threaded CPU execution with zero configuration.
