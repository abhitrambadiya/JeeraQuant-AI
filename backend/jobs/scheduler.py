"""
Local Data Collection & Maintenance Scheduler for JeeraQuant AI.
Runs daily after mandi close (18:00 IST) to pull live Data.gov.in mandi prices
and incremental Open-Meteo weather updates.
"""

import logging
import threading
import time
from datetime import datetime, date, timedelta
from typing import Dict, Any
import pytz
from backend.core.database import db_manager
from backend.services.connectors.datagov import DataGovConnector
from backend.services.connectors.open_meteo import OpenMeteoConnector

logger = logging.getLogger("jeeraquant.scheduler")
IST = pytz.timezone("Asia/Kolkata")


def run_daily_sync() -> Dict[str, Any]:
    """
    Runs one incremental sync cycle:
    1. Daily Jeera mandi prices from Data.gov.in (skipped cleanly if DATAGOV_API_KEY is unset).
    2. Incremental weather archive from Open-Meteo (free, no API key) through today.
    """
    today_ist = datetime.now(IST).date()
    results: Dict[str, Any] = {
        "ran_at": datetime.now(IST).isoformat(),
        "datagov": {},
        "open_meteo": {},
    }

    # 1. Data.gov.in mandi prices
    try:
        dg = DataGovConnector()
        results["datagov"] = dg.sync()
    except Exception as e:
        logger.error(f"Data.gov.in sync failed: {e}")
        results["datagov"] = {"status": "ERROR", "error": str(e), "records_inserted": 0}

    # 2. Incremental Open-Meteo weather (free, no key)
    try:
        con = db_manager.get_connection()
        try:
            row = con.execute(
                "SELECT MAX(observation_date) FROM weather_daily WHERE source_name = 'OPEN_METEO'"
            ).fetchone()
            last_obs = row[0] if row and row[0] else date(2026, 1, 1)
        finally:
            con.close()

        start_dt = last_obs + timedelta(days=1) if isinstance(last_obs, date) else date(2026, 1, 1)
        if start_dt <= today_ist:
            om = OpenMeteoConnector()
            om_res = om.sync(
                start_date=start_dt.strftime("%Y-%m-%d"),
                end_date=today_ist.strftime("%Y-%m-%d"),
            )
            results["open_meteo"] = {
                **om_res,
                "start_date": start_dt.strftime("%Y-%m-%d"),
                "end_date": today_ist.strftime("%Y-%m-%d"),
            }
            if om_res.get("records_inserted", 0) > 0:
                con = db_manager.get_connection()
                try:
                    con.execute("COPY weather_daily TO 'data/gold/weather_daily.parquet' (FORMAT PARQUET);")
                finally:
                    con.close()
        else:
            results["open_meteo"] = {
                "status": "UP_TO_DATE",
                "records_inserted": 0,
                "end_date": str(last_obs),
            }
    except Exception as e:
        logger.error(f"Open-Meteo sync failed: {e}")
        results["open_meteo"] = {"status": "ERROR", "error": str(e), "records_inserted": 0}

    return results


class LocalScheduler:
    def __init__(self):
        self._running = False
        self._thread = None
        self.last_daily_run = None

    def start(self):
        if self._running:
            return
        self._running = True
        self._thread = threading.Thread(target=self._run_loop, daemon=True)
        self._thread.start()
        logger.info("Local job scheduler started (Asia/Kolkata timezone).")

    def stop(self):
        self._running = False
        logger.info("Local job scheduler stopped.")

    def _run_loop(self):
        while self._running:
            try:
                now_ist = datetime.now(IST)
                today_str = now_ist.strftime("%Y-%m-%d")
                if self.last_daily_run != today_str and now_ist.hour >= 18:
                    self._execute_daily_job(today_str)
                time.sleep(60)
            except Exception as e:
                logger.error(f"Scheduler tick error: {e}")
                time.sleep(60)

    def _execute_daily_job(self, today_str: str):
        logger.info(f"Running automated daily sync for {today_str}...")
        res = run_daily_sync()
        self.last_daily_run = today_str
        logger.info(f"Daily sync completed: {res}")


scheduler = LocalScheduler()
