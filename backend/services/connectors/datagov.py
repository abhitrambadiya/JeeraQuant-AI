"""
Data.gov.in Connector for JeeraQuant AI.
Connects to Open Government Data (OGD) Platform India daily mandi price API
(resource 9ef84268-d588-465a-a308-a864a43d0070 — Agmarknet current daily prices).
"""

import os
import re
import uuid
import logging
from collections import defaultdict
from datetime import datetime, date
from statistics import median
from pathlib import Path
from typing import Dict, Any, List, Optional
from dotenv import dotenv_values
from backend.services.connectors.base import BaseConnector
from backend.core.database import db_manager

logger = logging.getLogger("jeeraquant.datagov")
PROJECT_ROOT = Path(__file__).resolve().parents[3]


class DataGovConnector(BaseConnector):
    CATALOG_URL = "https://www.data.gov.in/catalog/current-daily-price-various-commodities-various-markets-mandi"
    API_URL = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"

    TARGET_STATES = ["Gujarat", "Rajasthan"]
    COMMODITY_QUERIES = ["Cummin Seed(Jeera)", "Cumin Seed", "Jeera"]
    PAGE_LIMIT = 250
    MAX_PAGES_PER_STATE = 10

    MARKET_ALIASES = {
        "unjha": "unjha",
        "rajkot": "rajkot",
        "gondal": "gondal",
        "jodhpur": "jodhpur",
        "nagaur": "nagaur",
        "merta city": "merta_city",
        "mertacity": "merta_city",
        "merta": "merta_city",
        "merta_city": "merta_city",
    }

    def __init__(self, raw_storage_dir: str = "data/raw/datagov"):
        super().__init__("DATA_GOV_IN", raw_storage_dir)
        self.api_key = self._resolve_api_key()

    @staticmethod
    def _resolve_api_key() -> str:
        key = os.environ.get("DATAGOV_API_KEY", "").strip()
        if not key:
            env_path = PROJECT_ROOT / ".env"
            if env_path.exists():
                key = str(dotenv_values(env_path).get("DATAGOV_API_KEY") or "").strip()
        return key

    @staticmethod
    def is_jeera_commodity(commodity_name: str) -> bool:
        c = (commodity_name or "").strip().lower()
        return any(tok in c for tok in ("jeera", "cummin", "cumin"))

    @classmethod
    def map_market_id(cls, market_name: str) -> Optional[str]:
        raw = (market_name or "").strip().lower()
        if not raw:
            return None
        if raw in cls.MARKET_ALIASES:
            return cls.MARKET_ALIASES[raw]
        # Strip trailing suffixes like "(apmc)", "apmc", "mandi", "(f&v)", "(grain)"
        cleaned = re.sub(r"\s*\([^)]*\)\s*", " ", raw)
        cleaned = re.sub(r"\b(apmc|mandi|yard|market)\b", "", cleaned)
        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        if cleaned in cls.MARKET_ALIASES:
            return cls.MARKET_ALIASES[cleaned]
        for alias, market_id in cls.MARKET_ALIASES.items():
            if re.search(rf"\b{re.escape(alias)}\b", cleaned):
                return market_id
        return None

    @staticmethod
    def parse_arrival_date(raw_date: Any) -> Optional[date]:
        if raw_date is None:
            return None
        s = str(raw_date).strip()
        if not s:
            return None
        for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d", "%Y/%m/%d"):
            try:
                return datetime.strptime(s[:10], fmt).date()
            except ValueError:
                continue
        return None

    @classmethod
    def parse_api_records(cls, raw_records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Filters Data.gov.in OGD rows to registered Jeera mandis, validates prices,
        and collapses multiple varieties/grades per (market_id, trade_date) cleanly.
        """
        grouped: Dict[tuple, List[Dict[str, Any]]] = defaultdict(list)

        for row in raw_records:
            commodity = str(row.get("commodity", ""))
            if not cls.is_jeera_commodity(commodity):
                continue

            market_id = cls.map_market_id(str(row.get("market", "")))
            if not market_id:
                continue

            trade_dt = cls.parse_arrival_date(row.get("arrival_date"))
            if trade_dt is None:
                continue

            try:
                modal_p = float(row.get("modal_price", 0) or 0)
                min_p = float(row.get("min_price", 0) or 0)
                max_p = float(row.get("max_price", 0) or 0)
            except (TypeError, ValueError):
                continue

            if modal_p <= 0:
                continue
            if min_p <= 0:
                min_p = modal_p
            if max_p <= 0:
                max_p = modal_p
            if min_p > max_p:
                min_p, max_p = max_p, min_p

            grouped[(market_id, trade_dt)].append({
                "modal_price": modal_p,
                "min_price": min_p,
                "max_price": max_p,
                "grade": str(row.get("grade", "")).strip().upper(),
                "variety": str(row.get("variety", "")).strip(),
            })

        normalized: List[Dict[str, Any]] = []
        for (market_id, trade_dt), entries in sorted(grouped.items()):
            # Prefer FAQ grade rows when present; otherwise use all valid grades
            faq_entries = [e for e in entries if e["grade"] == "FAQ"]
            chosen = faq_entries if faq_entries else entries

            modal_p = round(float(median([e["modal_price"] for e in chosen])), 2)
            min_p = round(float(min(e["min_price"] for e in chosen)), 2)
            max_p = round(float(max(e["max_price"] for e in chosen)), 2)

            if modal_p < min_p:
                min_p = modal_p
            if modal_p > max_p:
                max_p = modal_p

            d_str = trade_dt.strftime("%Y-%m-%d")
            normalized.append({
                "market_id": market_id,
                "trade_date": d_str,
                "modal_price": modal_p,
                "min_price": min_p,
                "max_price": max_p,
                "arrival_quantity": 0.0,  # Resource 9ef84268 omits arrival volume; existing value preserved on conflict
                "source_record_id": f"DGOV_{market_id}_{trade_dt.strftime('%Y%m%d')}",
            })

        return normalized

    def _fetch_state_records(self, state: str, api_key: str) -> List[Dict[str, Any]]:
        """
        Fetches Jeera records for one state.
        Data.gov.in tokenizes filters[commodity] on whitespace (so 'Cummin Seed(Jeera)'
        can return 'Castor Seed'), so every row is strictly checked with is_jeera_commodity()
        and state pagination is used to guarantee complete coverage.
        """
        collected: List[Dict[str, Any]] = []

        # Fast path: targeted state + commodity filter queries (strictly filtered client-side)
        for comm in self.COMMODITY_QUERIES:
            params = {
                "api-key": api_key,
                "format": "json",
                "limit": self.PAGE_LIMIT,
                "offset": 0,
                "filters[state]": state,
                "filters[commodity]": comm,
            }
            resp = self.fetch_with_retry(self.API_URL, params=params, timeout=15)
            payload = resp.json()
            if "records" not in payload:
                message = payload.get("message") or payload.get("error") or "Unexpected API response"
                raise RuntimeError(f"Data.gov.in API error: {message}")
            recs = [r for r in payload.get("records", []) if self.is_jeera_commodity(str(r.get("commodity", "")))]
            if recs:
                collected.extend(recs)

        if collected:
            return collected

        # Fallback: paginate state rows to catch unseen spelling variants or exact-match misses
        for page in range(self.MAX_PAGES_PER_STATE):
            params = {
                "api-key": api_key,
                "format": "json",
                "limit": self.PAGE_LIMIT,
                "offset": page * self.PAGE_LIMIT,
                "filters[state]": state,
            }
            resp = self.fetch_with_retry(self.API_URL, params=params, timeout=15)
            payload = resp.json()
            if "records" not in payload:
                message = payload.get("message") or payload.get("error") or "Unexpected API response"
                raise RuntimeError(f"Data.gov.in API error: {message}")
            recs = payload.get("records", [])
            if not recs:
                break
            collected.extend(r for r in recs if self.is_jeera_commodity(str(r.get("commodity", ""))))
            if len(recs) < self.PAGE_LIMIT:
                break

        return collected

    def _record_sync_history(
        self,
        started_at: datetime,
        status: str,
        records_added: int = 0,
        error_message: Optional[str] = None,
    ) -> None:
        con = db_manager.get_connection()
        try:
            sync_id = f"SYNC_DGOV_{started_at.strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}"
            completed_at = datetime.now()
            con.execute("""
                INSERT INTO source_sync_history (
                    id, source_name, sync_started_at, sync_completed_at,
                    status, records_added, records_updated, error_message, freshness_timestamp
                ) VALUES (?, 'DATA_GOV_IN', ?, ?, ?, ?, 0, ?, ?)
            """, (
                sync_id,
                started_at,
                completed_at,
                status,
                records_added,
                error_message,
                completed_at if status == "SUCCESS" else None,
            ))
        except Exception as e:
            logger.warning(f"[DATA_GOV_IN] Could not record sync history: {e}")
        finally:
            con.close()

    def test_connection(self) -> Dict[str, Any]:
        api_key = self._resolve_api_key()
        self.api_key = api_key
        if not api_key:
            return {
                "status": "AUTH_REQUIRED",
                "provider": self.name,
                "message": "Set DATAGOV_API_KEY in .env to enable live daily mandi price sync.",
                "catalog_url": self.CATALOG_URL,
            }
        try:
            params = {"api-key": api_key, "format": "json", "limit": 1}
            resp = self.fetch_with_retry(self.API_URL, params=params, timeout=10)
            data = resp.json()
            if "records" in data:
                self.last_status = "CONNECTED"
                return {
                    "status": "CONNECTED",
                    "provider": self.name,
                    "http_code": 200,
                    "total_available": data.get("total"),
                }
            return {
                "status": "AUTH_FAILED",
                "provider": self.name,
                "message": data.get("message") or "Invalid API key response",
            }
        except Exception as e:
            self.last_status = "ERROR"
            self.error_message = str(e)
            return {"status": "ERROR", "provider": self.name, "error": str(e)}

    def sync(self, states: Optional[List[str]] = None, export_parquet: bool = True, **kwargs) -> Dict[str, Any]:
        started_at = datetime.now()
        api_key = self._resolve_api_key()
        self.api_key = api_key
        if not api_key:
            msg = "DATAGOV_API_KEY is not set in .env."
            self.last_status = "AUTH_REQUIRED"
            self.error_message = msg
            return {"status": "SKIPPED", "provider": self.name, "reason": msg, "records_inserted": 0}

        target_states = states or self.TARGET_STATES
        all_raw: List[Dict[str, Any]] = []

        try:
            for state in target_states:
                all_raw.extend(self._fetch_state_records(state, api_key))

            ts = started_at.strftime("%Y%m%d_%H%M%S")
            if all_raw:
                self.save_raw_response(all_raw, f"datagov_jeera_{ts}.json")

            normalized = self.parse_api_records(all_raw)
            inserted = 0
            if normalized:
                from backend.services.connectors.agmarknet import AgmarknetConnector
                inserted = AgmarknetConnector().ingest_records(normalized, source_tag="DATA_GOV_IN")
                if export_parquet and inserted > 0:
                    con = db_manager.get_connection()
                    try:
                        con.execute("COPY mandi_prices TO 'data/gold/mandi_prices.parquet' (FORMAT PARQUET);")
                    finally:
                        con.close()

            self.last_sync_time = datetime.now()
            self.last_status = "SUCCESS"
            self.error_message = None
            self._record_sync_history(started_at, "SUCCESS", records_added=inserted)

            return {
                "status": "SUCCESS",
                "provider": self.name,
                "raw_matched": len(all_raw),
                "records_inserted": inserted,
                "latest_date": max((r["trade_date"] for r in normalized), default=None),
                "markets_updated": sorted({r["market_id"] for r in normalized}),
            }
        except Exception as e:
            err = str(e)
            self.last_status = "ERROR"
            self.error_message = err
            self._record_sync_history(started_at, "FAILED", records_added=0, error_message=err)
            logger.error(f"[DATA_GOV_IN] Sync failed: {err}")
            return {"status": "ERROR", "provider": self.name, "error": err, "records_inserted": 0}
