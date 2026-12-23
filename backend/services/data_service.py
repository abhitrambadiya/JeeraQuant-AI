"""
Data Quality, Provenance & Dataset Explorer Service for JeeraQuant AI.
Provides dataset inspection, anomaly scanning, connector status aggregation, and export functionality.
"""

from typing import Dict, Any, List, Optional
import os
from datetime import datetime
import pandas as pd
from backend.core.database import db_manager
from backend.services.connectors.agmarknet import AgmarknetConnector
from backend.services.connectors.ncdex import NcdexConnector
from backend.services.connectors.nasa_power import NasaPowerConnector
from backend.services.connectors.open_meteo import OpenMeteoConnector
from backend.services.connectors.datagov import DataGovConnector
from backend.services.connectors.spices_board import SpicesBoardConnector
from backend.services.connectors.crop_statistics import CropStatisticsConnector
from backend.services.connectors.local_importer import LocalFileImporter


class DataService:
    def get_datasets_overview(self) -> List[Dict[str, Any]]:
        con = db_manager.get_connection()
        try:
            datasets = []

            # 1. Mandi Prices
            p_stats = con.execute("""
                SELECT COUNT(*) as row_count, MIN(trade_date) as min_date, MAX(trade_date) as max_date,
                       COUNT(DISTINCT market_id) as market_count
                FROM mandi_prices
            """).fetchone()
            datasets.append({
                "dataset_name": "mandi_prices",
                "layer": "GOLD",
                "category": "Spot Prices & Arrivals",
                "row_count": p_stats[0],
                "earliest_date": str(p_stats[1]),
                "latest_date": str(p_stats[2]),
                "markets_count": p_stats[3],
                "storage_format": "Parquet & DuckDB",
                "source": "AGMARKNET"
            })

            # 2. Futures Daily Prices
            f_stats = con.execute("""
                SELECT COUNT(*), MIN(trade_date), MAX(trade_date), COUNT(DISTINCT contract_symbol)
                FROM futures_daily_prices
            """).fetchone()
            datasets.append({
                "dataset_name": "futures_daily_prices",
                "layer": "GOLD",
                "category": "NCDEX Futures Bhavcopy",
                "row_count": f_stats[0],
                "earliest_date": str(f_stats[1]),
                "latest_date": str(f_stats[2]),
                "markets_count": f_stats[3],
                "storage_format": "Parquet & DuckDB",
                "source": "NCDEX"
            })

            # 3. Weather Daily
            w_stats = con.execute("""
                SELECT COUNT(*), MIN(observation_date), MAX(observation_date), COUNT(DISTINCT region_id)
                FROM weather_daily
            """).fetchone()
            datasets.append({
                "dataset_name": "weather_daily",
                "layer": "GOLD",
                "category": "Agroclimatology & Reanalysis",
                "row_count": w_stats[0],
                "earliest_date": str(w_stats[1]),
                "latest_date": str(w_stats[2]),
                "markets_count": w_stats[3],
                "storage_format": "Parquet & DuckDB",
                "source": "NASA POWER & Open-Meteo"
            })

            # 4. Export Statistics
            e_stats = con.execute("SELECT COUNT(*), MIN(period_start), MAX(period_end) FROM export_statistics").fetchone()
            datasets.append({
                "dataset_name": "export_statistics",
                "layer": "SILVER",
                "category": "Spices Board Trade Data",
                "row_count": e_stats[0],
                "earliest_date": str(e_stats[1]),
                "latest_date": str(e_stats[2]),
                "markets_count": 1,
                "storage_format": "Parquet & DuckDB",
                "source": "Spices Board India"
            })

            # 5. Crop Production (APY)
            c_stats = con.execute("SELECT COUNT(*), MIN(crop_year), MAX(crop_year) FROM crop_production").fetchone()
            datasets.append({
                "dataset_name": "crop_production",
                "layer": "SILVER",
                "category": "Acreage, Yield & Production",
                "row_count": c_stats[0],
                "earliest_date": str(c_stats[1]),
                "latest_date": str(c_stats[2]),
                "markets_count": 2,
                "storage_format": "Parquet & DuckDB",
                "source": "DES Agri APY"
            })

            return datasets
        finally:
            con.close()

    def get_data_quality_report(self) -> Dict[str, Any]:
        """Runs automated verification checks across stored records."""
        con = db_manager.get_connection()
        try:
            # Check 1: Negative or impossible prices
            invalid_p = con.execute("SELECT COUNT(*) FROM mandi_prices WHERE modal_price <= 0 OR min_price <= 0").fetchone()[0]

            # Check 2: Modal outside bounds
            bound_errs = con.execute("SELECT COUNT(*) FROM mandi_prices WHERE modal_price < min_price OR modal_price > max_price").fetchone()[0]

            # Check 3: Suspicious spikes (>40% daily jump)
            spikes = con.execute("""
                WITH diffs AS (
                    SELECT modal_price, LAG(modal_price) OVER (PARTITION BY market_id ORDER BY trade_date) as prev_p
                    FROM mandi_prices
                )
                SELECT COUNT(*) FROM diffs WHERE prev_p > 0 AND ABS(modal_price - prev_p) / prev_p > 0.40
            """).fetchone()[0]

            # Check 4: Missing futures prices
            missing_fut = con.execute("SELECT COUNT(*) FROM futures_daily_prices WHERE settlement_price IS NULL OR settlement_price <= 0").fetchone()[0]

            # Check 5: Duplicate dates per market
            dups = con.execute("""
                SELECT COUNT(*) FROM (
                    SELECT market_id, trade_date, COUNT(*) as c
                    FROM mandi_prices
                    GROUP BY market_id, trade_date
                    HAVING c > 1
                )
            """).fetchone()[0]

            checks = [
                {"name": "Zero/Negative Price Check", "status": "PASSED" if invalid_p == 0 else "FAILED", "flagged_count": invalid_p, "severity": "CRITICAL"},
                {"name": "Modal Price Range Check (Min <= Modal <= Max)", "status": "PASSED" if bound_errs == 0 else "WARNING", "flagged_count": bound_errs, "severity": "HIGH"},
                {"name": "Extreme Daily Price Spikes (>40%)", "status": "PASSED" if spikes < 5 else "FLAGGED", "flagged_count": spikes, "severity": "MEDIUM", "notes": "Legitimate agricultural volatility preserved"},
                {"name": "Market Duplicate Records Check", "status": "PASSED" if dups == 0 else "FAILED", "flagged_count": dups, "severity": "CRITICAL"},
                {"name": "Futures Settlement Price Integrity", "status": "PASSED" if missing_fut == 0 else "WARNING", "flagged_count": missing_fut, "severity": "HIGH"},
            ]

            all_passed = all(c["status"] == "PASSED" for c in checks if c["severity"] == "CRITICAL")
            return {
                "overall_quality_status": "EXCELLENT" if all_passed else "NEEDS_ATTENTION",
                "timestamp": datetime.now().isoformat(),
                "checks": checks
            }
        finally:
            con.close()

    def get_sources_status(self) -> List[Dict[str, Any]]:
        """Aggregates connection health and metadata for all 7 configured providers."""
        con = db_manager.get_connection()
        try:
            # Check row counts in db
            agm_count = con.execute("SELECT COUNT(*) FROM mandi_prices WHERE source_name LIKE 'AGMARKNET%'").fetchone()[0]
            dg_row = con.execute("SELECT COUNT(*), MIN(trade_date), MAX(trade_date) FROM mandi_prices WHERE source_name = 'DATA_GOV_IN'").fetchone()
            dg_count, dg_min, dg_max = dg_row[0], dg_row[1], dg_row[2]
            dg_last_sync_row = con.execute("""
                SELECT sync_completed_at, status FROM source_sync_history
                WHERE source_name = 'DATA_GOV_IN'
                ORDER BY sync_started_at DESC LIMIT 1
            """).fetchone()
            ncdex_count = con.execute("SELECT COUNT(*) FROM futures_daily_prices").fetchone()[0]
            nasa_count = con.execute("SELECT COUNT(*) FROM weather_daily WHERE source_name = 'NASA_POWER'").fetchone()[0]
            om_row = con.execute("SELECT COUNT(*), MIN(observation_date), MAX(observation_date) FROM weather_daily WHERE source_name = 'OPEN_METEO'").fetchone()
            om_count, om_min, om_max = om_row[0], om_row[1], om_row[2]
            exp_count = con.execute("SELECT COUNT(*) FROM export_statistics").fetchone()[0]
            crop_count = con.execute("SELECT COUNT(*) FROM crop_production").fetchone()[0]

            has_datagov_key = bool(DataGovConnector._resolve_api_key())
            dg_period = f"{dg_min} to {dg_max}" if dg_count > 0 and dg_min and dg_max else "Live daily forward feed"
            dg_last_sync = str(dg_last_sync_row[0])[:16] if dg_last_sync_row and dg_last_sync_row[0] else ("Not synced yet" if has_datagov_key else "Waiting for API key")
            dg_status = "Connected" if (has_datagov_key and dg_count > 0) else ("Key configured" if has_datagov_key else "API key needed")
            om_period = f"{om_min} to {om_max}" if om_count > 0 and om_min and om_max else "2021 to present"

            sources = [
                {
                    "id": "agmarknet",
                    "name": "AGMARKNET",
                    "category": "Spot Mandi Prices & Arrivals",
                    "website": "https://agmarknet.gov.in",
                    "status": "Connected" if agm_count > 0 else "Configured",
                    "historical_period": "2020 to 2026",
                    "records_count": agm_count,
                    "freshness": "Current Session",
                    "last_sync": "Active",
                    "notes": "Primary benchmark data feed for Unjha and regional mandis."
                },
                {
                    "id": "ncdex",
                    "name": "NCDEX",
                    "category": "Exchange Futures & Bhavcopy",
                    "website": "https://www.ncdex.com",
                    "status": "Connected" if ncdex_count > 0 else "Configured",
                    "historical_period": "2020 to 2026",
                    "records_count": ncdex_count,
                    "freshness": "Daily Bhavcopy",
                    "last_sync": "Active",
                    "notes": "Jeera futures settlements, volume, and open interest."
                },
                {
                    "id": "nasa_power",
                    "name": "NASA POWER",
                    "category": "Agroclimatology Meteorology",
                    "website": "https://power.larc.nasa.gov",
                    "status": "Connected" if nasa_count > 0 else "Configured",
                    "historical_period": "2021 to 2024",
                    "records_count": nasa_count,
                    "freshness": "Official NASA Point API",
                    "last_sync": "Active",
                    "notes": "Daily temperatures, rainfall, and solar radiation for Gujarat & Rajasthan."
                },
                {
                    "id": "open_meteo",
                    "name": "Open-Meteo",
                    "category": "Reanalysis & Weather Forecasts",
                    "website": "https://open-meteo.com",
                    "status": "Connected" if om_count > 0 else "Configured",
                    "historical_period": om_period,
                    "records_count": om_count,
                    "freshness": "Open Archive Reanalysis",
                    "last_sync": str(om_max) if om_max else "Active",
                    "notes": "High-resolution regional weather archive (free, no API key)."
                },
                {
                    "id": "spices_board",
                    "name": "Spices Board India",
                    "category": "Trade & Export Statistics",
                    "website": "https://www.indianspices.com",
                    "status": "Connected" if exp_count > 0 else "Manual Import Required",
                    "historical_period": "FY20-21 to FY24-25",
                    "records_count": exp_count,
                    "freshness": "Annual & Quarterly Releases",
                    "last_sync": "Active",
                    "notes": "Official export volumes and export value realizations."
                },
                {
                    "id": "crop_statistics",
                    "name": "DES Agri Crop APY",
                    "category": "Area, Production & Yield",
                    "website": "https://data.desagri.gov.in",
                    "status": "Connected" if crop_count > 0 else "Configured",
                    "historical_period": "2020-21 to 2023-24",
                    "records_count": crop_count,
                    "freshness": "Annual Survey Releases",
                    "last_sync": "Active",
                    "notes": "State & district cumin sowing area and production estimates."
                },
                {
                    "id": "datagov",
                    "name": "Data.gov.in (OGD)",
                    "category": "Automated Mandi Price Feed",
                    "website": "https://www.data.gov.in",
                    "status": dg_status,
                    "historical_period": dg_period,
                    "records_count": dg_count,
                    "freshness": f"Last sync: {dg_last_sync}" if has_datagov_key else "Set DATAGOV_API_KEY in .env",
                    "last_sync": dg_last_sync,
                    "notes": "Official daily Agmarknet prices via OGD API. Free key required; runs daily at 18:00 IST or via Sync now."
                }
            ]
            return sources
        finally:
            con.close()

    def get_dataset_records(
        self,
        dataset_name: str = "mandi_prices",
        limit: int = 50,
        offset: int = 0,
        search: Optional[str] = None
    ) -> Dict[str, Any]:
        """Queries rows, total count, columns and data types for data explorer."""
        valid_tables = [
            "mandi_prices", "futures_daily_prices", "weather_daily",
            "crop_production", "export_statistics", "markets", "model_registry"
        ]
        if dataset_name not in valid_tables:
            dataset_name = "mandi_prices"

        con = db_manager.get_connection()
        try:
            total_count = con.execute(f"SELECT COUNT(*) FROM {dataset_name}").fetchone()[0]

            # Get columns info
            cols_info = con.execute(f"PRAGMA table_info({dataset_name})").fetchdf()
            columns = cols_info["name"].tolist()

            # Query data
            query = f"SELECT * FROM {dataset_name}"
            params = []
            if search:
                # search across text columns
                search_clauses = []
                for col in columns:
                    search_clauses.append(f"CAST({col} AS VARCHAR) LIKE ?")
                    params.append(f"%{search}%")
                if search_clauses:
                    query += " WHERE " + " OR ".join(search_clauses)
            
            # Default sorting if date column exists
            if "trade_date" in columns:
                query += " ORDER BY trade_date DESC"
            elif "observation_date" in columns:
                query += " ORDER BY observation_date DESC"
            elif "trained_at" in columns:
                query += " ORDER BY trained_at DESC"

            query += f" LIMIT {limit} OFFSET {offset}"

            df = con.execute(query, tuple(params) if params else None).fetchdf()
            
            # Convert timestamp/date to str and NaN to null
            for col in df.columns:
                if pd.api.types.is_datetime64_any_dtype(df[col]) or isinstance(df[col].iloc[0] if len(df) > 0 else None, (datetime,)):
                    df[col] = df[col].astype(str)

            rows = df.where(pd.notnull(df), None).to_dict(orient="records")

            return {
                "dataset_name": dataset_name,
                "total_rows": total_count,
                "limit": limit,
                "offset": offset,
                "columns": columns,
                "rows": rows
            }
        finally:
            con.close()


data_service = DataService()
