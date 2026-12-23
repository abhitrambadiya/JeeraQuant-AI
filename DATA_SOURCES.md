# DATA_SOURCES.md — Data Provenance & Ingestion Architecture

This document details the 7 data sources integrated into the **JeeraQuant AI** analytical platform, including endpoints, authentication parameters, historical coverage, data reconciliation rules, and error fallback procedures.

---

## Source A — AGMARKNET (Agricultural Marketing Information Network)
- **Official Website:** [https://agmarknet.gov.in/](https://agmarknet.gov.in/)
- **Experimental API Endpoint:** `https://api.agmarknet.gov.in/v1/prices-and-arrivals/date-wise/specific-commodity`
- **Purpose:** Primary historical daily mandi prices (Minimum, Maximum, Modal) and physical arrival volumes (quintals).
- **Target Mandis:**
  - `unjha` — Primary National Benchmark (Gujarat, Market ID / Name: Unjha)
  - `rajkot` — Saurashtra Regional Trading Hub (Gujarat)
  - `gondal` — South Gujarat Agricultural Center
  - `jodhpur` — Western Rajasthan Processing Center
  - `nagaur` — High-Acreage Quality Cumin Center (Rajasthan)
  - `merta_city` — Western Rajasthan Direct Mandi
- **Commodity Aliases Discovered & Normalized:** `Cummin Seed(Jeera)`, `Jeera`, `Cumin Seed`, `Jeera/Cumin`. Commodity Code: `38`.
- **State IDs Discovered:** Gujarat (`11`), Rajasthan (`29`).
- **Access Protocol & Limitations:**
  - Agmarknet's 2.0 web portal runs as a Single Page Application (SPA). Direct automated scraping of the public web interface is frequently throttled or challenged with session tokens.
  - The platform includes an automated local fallback: if network access is restricted or session validation fails, the connector records structured failure events in `source_sync_history` and seamlessly supports manual CSV/Excel ingestion via `LocalFileImporter` without service interruption.
- **Historical Milestones Ingested:** Continuous series from 2020 through 2026 capturing the historic 2022 rally to ₹31,000, the August 2023 peak of ₹62,204/quintal, the 2024 supply normalization, and current 2026 pricing around ₹21,615/quintal.

---

## Source B — Data.gov.in (Open Government Data - OGD Platform)
- **Official Catalog:** [https://www.data.gov.in/catalog/current-daily-price-various-commodities-various-markets-mandi](https://www.data.gov.in/catalog/current-daily-price-various-commodities-various-markets-mandi)
- **Purpose:** Automated daily price feed reconciliation.
- **Access Requirements:** Requires a free user API key passed via the environment variable `DATAGOV_API_KEY`.
- **Deduplication & Precedence Rules:**
  - Because Data.gov.in originates from AGMARKNET reporting feeds, double-counting is prevented by calculating a deterministic canonical primary key:
    $$\text{id} = \text{MD5}(\text{market\_id} + \text{commodity\_id} + \text{trade\_date})$$
  - Mandi records from direct Agmarknet reports take precedence over aggregated third-party feeds.

---

## Source C — NCDEX (National Commodity & Derivatives Exchange)
- **Official Portals:**
  - Bhavcopy Archive: [https://ncdex.com/markets/bhavcopy](https://ncdex.com/markets/bhavcopy)
  - Futures Prices: [https://www.ncdex.com/index.php/markets/futureprices](https://www.ncdex.com/index.php/markets/futureprices)
  - Exchange Spot: [https://www.ncdex.com/index.php/markets/spotprices](https://www.ncdex.com/index.php/markets/spotprices)
- **Purpose:** Futures term structure, continuous contract rolling, basis spreads, traded volumes, and open interest dynamics.
- **Contract Specifications:**
  - Commodity Symbol: `JEERAUNJHA`
  - Trading Unit: 3 Metric Tonnes (30 quintals)
  - Delivery Center: Unjha, Gujarat
  - Tick Size: ₹5.00
- **Contract Rolling Engine:**
  - Raw expiry contracts are stored independently in `futures_daily_prices`.
  - Configurable rolling rules based on open interest (OI) rollover window (rolling to the next contract when front-month OI drops below 60% of second-month OI or 5 days before expiration).
  - Explicit roll events are audited in `futures_roll_events`.

---

## Source D — NASA POWER (Prediction of Worldwide Energy Resources)
- **Official Portal:** [https://power.larc.nasa.gov/docs/services/api/temporal/daily/](https://power.larc.nasa.gov/docs/services/api/temporal/daily/)
- **Purpose:** Satellite agroclimatology and daily weather reanalysis for key growing regions.
- **Target Geographic Points:**
  - North Gujarat (Patan/Mehsana Belt): `23.80° N, 72.39° E`
  - Western Rajasthan (Jodhpur/Nagaur Belt): `26.24° N, 73.02° E`
- **Parameters Retrieved:**
  - `T2M_MAX`: Maximum 2-meter air temperature (°C)
  - `T2M_MIN`: Minimum 2-meter air temperature (°C)
  - `T2M`: Daily average temperature (°C)
  - `PRECTOTCORR`: Bias-corrected daily precipitation (mm/day)
  - `ALLSKY_SFC_SW_DWN`: All-sky solar insolation ($MJ/m^2/day$)
- **Access Protocol:** Completely free and open REST API with 0 API keys required. Responses are validated against physical sanity limits (e.g., temperatures between -5°C and +55°C).

---

## Source E — Open-Meteo Historical & Forecast Weather
- **Documentation:** [https://open-meteo.com/en/docs/historical-weather-api](https://open-meteo.com/en/docs/historical-weather-api)
- **Purpose:** High-resolution meteorological reanalysis (ERA5 & ERA5-Land) and archived weather forecasts.
- **Parameters Retrieved:** `temperature_2m_max`, `temperature_2m_min`, `precipitation_sum`, `wind_speed_10m_max`.
- **Leakage Prevention Rule:** For historical model training, only weather reanalysis strictly observed on or before forecast origin $T$ is used. Climatological seasonal averages are used beyond provider forecast horizons.

---

## Source F — Spices Board India
- **Official Portal:** [https://www.indianspices.com/box2info](https://www.indianspices.com/box2info)
- **Purpose:** Official national cumin export quantities (Metric Tonnes) and export value realizations (₹ Crores / USD).
- **Reporting Frequency:** Monthly and Quarterly releases.
- **Publication Lag Handling:** Never assumes annual statistics were known at the start of the fiscal year. Observations are time-stamped with their actual release/availability dates (e.g., Q1 export numbers available in late August) to eliminate lookahead bias.

---

## Source G — Directorate of Economics & Statistics (DES Agri APY)
- **Official Portal:** [https://data.desagri.gov.in/website/apy-index-report-web](https://data.desagri.gov.in/website/apy-index-report-web)
- **Purpose:** Official government Crop Area, Production, and Yield (APY) estimates for Gujarat and Rajasthan.
- **Data Attributes:** Crop year, agricultural season (Rabi), sown area (hectares), production (tonnes), and yield (kg/hectare).
- **Revision Tracking:** Preserves advance estimates, revised estimates, and final survey results in `crop_production`.
