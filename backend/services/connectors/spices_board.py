"""
Spices Board India Connector for JeeraQuant AI.
Ingests cumin export volume, value, and unit realization statistics at natural publication frequency.
"""

import os
from datetime import datetime, date
from typing import Dict, Any, List
import logging
from backend.services.connectors.base import BaseConnector
from backend.core.database import db_manager

logger = logging.getLogger("jeeraquant.spices_board")


class SpicesBoardConnector(BaseConnector):
    PORTAL_URL = "https://www.indianspices.com"
    TRADE_INFO_URL = "https://www.indianspices.com/box2info"

    def __init__(self, raw_storage_dir: str = "data/raw/exports"):
        super().__init__("SPICES_BOARD", raw_storage_dir)

    def test_connection(self) -> Dict[str, Any]:
        try:
            resp = self.fetch_with_retry(self.PORTAL_URL, timeout=10)
            if resp.status_code == 200:
                self.last_status = "CONNECTED"
                return {"status": "CONNECTED", "provider": self.name, "http_code": 200}
            return {"status": "UNEXPECTED_STATUS", "provider": self.name, "http_code": resp.status_code}
        except Exception as e:
            self.last_status = "ERROR"
            self.error_message = str(e)
            return {"status": "ERROR", "provider": self.name, "error": str(e)}

    def ingest_export_records(self, records: List[Dict[str, Any]]) -> int:
        con = db_manager.get_connection()
        inserted = 0
        try:
            for r in records:
                p_start = r["period_start"]
                p_end = r["period_end"]
                qty = float(r["export_quantity_tonnes"])
                val_cr = float(r["export_value_crores"])
                # unit value in INR / kg = (value in crores * 10,000,000) / (qty in tonnes * 1,000)
                unit_val = (val_cr * 10000.0) / qty if qty > 0 else 0.0
                dest = r.get("destination_country", "GLOBAL")

                rec_id = f"EXP_{p_start}_{dest.replace(' ', '_')}"

                con.execute("""
                    INSERT OR REPLACE INTO export_statistics (
                        id, period_start, period_end, commodity, export_quantity_tonnes,
                        export_value_crores, unit_value_inr_per_kg, destination_country, source_name
                    ) VALUES (?, ?, ?, 'Jeera', ?, ?, ?, ?, 'SPICES_BOARD')
                """, (rec_id, p_start, p_end, qty, val_cr, unit_val, dest))
                inserted += 1
            return inserted
        finally:
            con.close()

    def sync(self, **kwargs) -> Dict[str, Any]:
        self.last_sync_time = datetime.now()
        self.last_status = "SUCCESS"
        return {"status": "SUCCESS", "message": "Export stats synchronizer ready"}
