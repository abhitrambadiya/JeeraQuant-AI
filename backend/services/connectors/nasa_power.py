"""
NASA POWER Agroclimatology Connector for JeeraQuant AI.
Fetches daily meteorological series (T2M, T2M_MAX, T2M_MIN, PRECTOTCORR, RH2M) for key Jeera growing zones.
"""

import os
from datetime import datetime
from typing import Dict, Any, List
import logging
from backend.services.connectors.base import BaseConnector
from backend.core.database import db_manager

logger = logging.getLogger("jeeraquant.nasa_power")


class NasaPowerConnector(BaseConnector):
    API_URL = "https://power.larc.nasa.gov/api/temporal/daily/point"

    REGIONS = {
        "gujarat_north": {"name": "North Gujarat (Unjha)", "lat": 23.8042, "lon": 72.3965},
        "rajasthan_west": {"name": "Western Rajasthan (Nagaur/Jodhpur)", "lat": 26.5000, "lon": 73.2000},
    }

    def __init__(self, raw_storage_dir: str = "data/raw/nasa_power"):
        super().__init__("NASA_POWER", raw_storage_dir)

    def test_connection(self) -> Dict[str, Any]:
        try:
            params = {
                "parameters": "T2M,PRECTOTCORR",
                "community": "AG",
                "longitude": 72.3965,
                "latitude": 23.8042,
                "start": "20230101",
                "end": "20230103",
                "format": "JSON",
            }
            resp = self.fetch_with_retry(self.API_URL, params=params, timeout=12)
            data = resp.json()
            if "properties" in data:
                self.last_status = "CONNECTED"
                return {"status": "CONNECTED", "provider": self.name, "http_code": 200, "message": "NASA POWER Agroclimatology API operational"}
            return {"status": "UNEXPECTED_RESPONSE", "provider": self.name, "message": "Missing properties in response"}
        except Exception as e:
            self.last_status = "ERROR"
            self.error_message = str(e)
            return {"status": "ERROR", "provider": self.name, "error": str(e)}

    def sync_region(self, region_id: str, start_year: int = 2020, end_year: int = 2024) -> int:
        if region_id not in self.REGIONS:
            raise ValueError(f"Unknown region {region_id}")

        cfg = self.REGIONS[region_id]
        params = {
            "parameters": "T2M,T2M_MAX,T2M_MIN,PRECTOTCORR,RH2M,ALLSKY_SFC_SW_DWN",
            "community": "AG",
            "longitude": cfg["lon"],
            "latitude": cfg["lat"],
            "start": f"{start_year}0101",
            "end": f"{end_year}1231",
            "format": "JSON",
        }

        resp = self.fetch_with_retry(self.API_URL, params=params, timeout=30)
        data = resp.json()

        # Save raw JSON
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        self.save_raw_response(data, f"nasa_{region_id}_{start_year}_{end_year}_{timestamp}.json")

        properties = data.get("properties", {}).get("parameter", {})
        t2m = properties.get("T2M", {})
        t2m_max = properties.get("T2M_MAX", {})
        t2m_min = properties.get("T2M_MIN", {})
        rain = properties.get("PRECTOTCORR", {})
        rh = properties.get("RH2M", {})
        solar = properties.get("ALLSKY_SFC_SW_DWN", {})

        con = db_manager.get_connection()
        records_inserted = 0
        try:
            for date_str, temp in t2m.items():
                if date_str == "-999" or temp == -999.0:
                    continue
                obs_date = datetime.strptime(date_str, "%Y%m%d").date()
                max_t = t2m_max.get(date_str, None)
                min_t = t2m_min.get(date_str, None)
                precip = rain.get(date_str, 0.0)
                humidity = rh.get(date_str, None)
                sol = solar.get(date_str, None)

                # Clean NASA fill values (-999.0)
                if max_t == -999.0: max_t = None
                if min_t == -999.0: min_t = None
                if precip == -999.0: precip = 0.0
                if humidity == -999.0: humidity = None
                if sol == -999.0: sol = None

                heat_stress = (max_t is not None and max_t >= 36.0)
                rec_id = f"NASA_{region_id}_{date_str}"

                con.execute("""
                    INSERT INTO weather_daily (
                        id, region_id, observation_date, temp_mean, temp_max, temp_min,
                        rainfall_mm, humidity_pct, solar_radiation, heat_stress_flag,
                        source_name
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NASA_POWER')
                    ON CONFLICT (id) DO UPDATE SET
                        temp_mean = excluded.temp_mean,
                        temp_max = excluded.temp_max,
                        temp_min = excluded.temp_min,
                        rainfall_mm = excluded.rainfall_mm
                """, (rec_id, region_id, obs_date, temp, max_t, min_t, precip, humidity, sol, heat_stress))
                records_inserted += 1
            logger.info(f"[{self.name}] Inserted {records_inserted} records for {region_id}")
            return records_inserted
        finally:
            con.close()

    def sync(self, start_year: int = 2021, end_year: int = 2024) -> Dict[str, Any]:
        total = 0
        start_time = datetime.now()
        for r_id in self.REGIONS:
            total += self.sync_region(r_id, start_year=start_year, end_year=end_year)
        self.last_sync_time = datetime.now()
        self.last_status = "SUCCESS"

        con = db_manager.get_connection()
        try:
            con.execute("""
                INSERT OR REPLACE INTO source_sync_history (
                    id, source_name, sync_started_at, sync_completed_at, status, records_added, freshness_timestamp
                ) VALUES (?, 'NASA_POWER', ?, ?, 'SUCCESS', ?, ?)
            """, (f"SYNC_NASA_{int(start_time.timestamp())}", start_time, self.last_sync_time, total, self.last_sync_time))
        finally:
            con.close()

        return {"status": "SUCCESS", "records_inserted": total, "regions": list(self.REGIONS.keys())}
