"""
Open-Meteo Historical Weather & Forecast Connector for JeeraQuant AI.
Provides reanalysis weather series and archived seasonal weather metrics.
"""

from datetime import datetime
from typing import Dict, Any
import logging
from backend.services.connectors.base import BaseConnector
from backend.core.database import db_manager

logger = logging.getLogger("jeeraquant.open_meteo")


class OpenMeteoConnector(BaseConnector):
    ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"

    REGIONS = {
        "gujarat_north": {"lat": 23.8042, "lon": 72.3965},
        "rajasthan_west": {"lat": 26.5000, "lon": 73.2000},
    }

    def __init__(self, raw_storage_dir: str = "data/raw/open_meteo"):
        super().__init__("OPEN_METEO", raw_storage_dir)

    def test_connection(self) -> Dict[str, Any]:
        try:
            params = {
                "latitude": 23.8042,
                "longitude": 72.3965,
                "start_date": "2023-01-01",
                "end_date": "2023-01-03",
                "daily": "temperature_2m_max,precipitation_sum",
                "timezone": "Asia/Kolkata",
            }
            resp = self.fetch_with_retry(self.ARCHIVE_URL, params=params, timeout=12)
            data = resp.json()
            if "daily" in data:
                self.last_status = "CONNECTED"
                return {"status": "CONNECTED", "provider": self.name, "http_code": 200, "message": "Open-Meteo Archive API operational"}
            return {"status": "UNEXPECTED_RESPONSE", "provider": self.name}
        except Exception as e:
            self.last_status = "ERROR"
            self.error_message = str(e)
            return {"status": "ERROR", "provider": self.name, "error": str(e)}

    def sync_region(self, region_id: str, start_date: str = "2021-01-01", end_date: str = "2024-12-31") -> int:
        if region_id not in self.REGIONS:
            raise ValueError(f"Unknown region {region_id}")

        coords = self.REGIONS[region_id]
        params = {
            "latitude": coords["lat"],
            "longitude": coords["lon"],
            "start_date": start_date,
            "end_date": end_date,
            "daily": "temperature_2m_mean,temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_mean",
            "timezone": "Asia/Kolkata",
        }

        resp = self.fetch_with_retry(self.ARCHIVE_URL, params=params, timeout=25)
        data = resp.json()

        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        self.save_raw_response(data, f"openmeteo_{region_id}_{start_date}_{end_date}_{timestamp}.json")

        daily = data.get("daily", {})
        dates = daily.get("time", [])
        t_mean = daily.get("temperature_2m_mean", [])
        t_max = daily.get("temperature_2m_max", [])
        t_min = daily.get("temperature_2m_min", [])
        precip = daily.get("precipitation_sum", [])
        rh = daily.get("relative_humidity_2m_mean", [])

        con = db_manager.get_connection()
        records_inserted = 0
        try:
            for i, d_str in enumerate(dates):
                obs_date = datetime.strptime(d_str, "%Y-%m-%d").date()
                mean_val = t_mean[i] if i < len(t_mean) else None
                max_val = t_max[i] if i < len(t_max) else None
                min_val = t_min[i] if i < len(t_min) else None
                pr_val = precip[i] if i < len(precip) else 0.0
                rh_val = rh[i] if i < len(rh) else None

                heat_stress = (max_val is not None and max_val >= 36.0)
                rec_id = f"OM_{region_id}_{d_str}"

                # Insert with OPEN_METEO source (if NASA didn't already populate or for secondary validation)
                con.execute("""
                    INSERT OR IGNORE INTO weather_daily (
                        id, region_id, observation_date, temp_mean, temp_max, temp_min,
                        rainfall_mm, humidity_pct, solar_radiation, heat_stress_flag,
                        source_name
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'OPEN_METEO')
                """, (rec_id, region_id, obs_date, mean_val, max_val, min_val, pr_val, rh_val, heat_stress))
                records_inserted += 1
            return records_inserted
        finally:
            con.close()

    def sync(self, start_date: str = "2021-01-01", end_date: str = "2026-11-04") -> Dict[str, Any]:
        total = 0
        for r in self.REGIONS:
            total += self.sync_region(r, start_date=start_date, end_date=end_date)
        self.last_sync_time = datetime.now()
        self.last_status = "SUCCESS"
        return {"status": "SUCCESS", "records_inserted": total}
