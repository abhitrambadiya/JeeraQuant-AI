"""
Base Connector Interface and Utilities for JeeraQuant AI.
Enforces retry with exponential backoff, rate limits, raw data persistence, and structured provenance.
"""

import os
import time
import json
import logging
from abc import ABC, abstractmethod
from typing import Dict, Any, Optional
from datetime import datetime
import requests

logger = logging.getLogger("jeeraquant.connectors")


class BaseConnector(ABC):
    def __init__(self, name: str, raw_storage_dir: str):
        self.name = name
        self.raw_storage_dir = raw_storage_dir
        os.makedirs(raw_storage_dir, exist_ok=True)
        self.last_sync_time: Optional[datetime] = None
        self.last_status: str = "INITIALIZED"
        self.error_message: Optional[str] = None

    def fetch_with_retry(
        self,
        url: str,
        params: Optional[Dict[str, Any]] = None,
        headers: Optional[Dict[str, str]] = None,
        max_retries: int = 3,
        backoff_factor: float = 1.5,
        timeout: int = 20,
    ) -> requests.Response:
        """Executes HTTP GET with exponential backoff and structured error recording."""
        req_headers = {"User-Agent": "JeeraQuant-AI/1.0 (Commodity Quantitative Research)"}
        if headers:
            req_headers.update(headers)

        attempt = 0
        last_exception = None

        while attempt < max_retries:
            try:
                logger.info(f"[{self.name}] Fetching {url} (Attempt {attempt+1}/{max_retries})")
                resp = requests.get(url, params=params, headers=req_headers, timeout=timeout)
                if resp.status_code == 200:
                    return resp
                elif resp.status_code in [429, 500, 502, 503, 504]:
                    wait_time = backoff_factor ** attempt * 2
                    logger.warning(f"[{self.name}] HTTP {resp.status_code}. Retrying in {wait_time:.1f}s...")
                    time.sleep(wait_time)
                else:
                    resp.raise_for_status()
            except Exception as e:
                last_exception = e
                wait_time = backoff_factor ** attempt * 2
                logger.warning(f"[{self.name}] Network error: {e}. Retrying in {wait_time:.1f}s...")
                time.sleep(wait_time)
            attempt += 1

        self.last_status = "FAILED"
        self.error_message = str(last_exception)
        raise RuntimeError(f"[{self.name}] Failed after {max_retries} attempts: {last_exception}")

    def save_raw_response(self, data: Any, filename: str) -> str:
        """Persists raw downloaded payload for auditable reproducibility."""
        path = os.path.join(self.raw_storage_dir, filename)
        with open(path, "w", encoding="utf-8") as f:
            if isinstance(data, (dict, list)):
                json.dump(data, f, indent=2, default=str)
            else:
                f.write(str(data))
        logger.info(f"[{self.name}] Raw payload saved to {path}")
        return path

    @abstractmethod
    def test_connection(self) -> Dict[str, Any]:
        """Validates network connectivity and provider availability."""
        pass

    @abstractmethod
    def sync(self, **kwargs) -> Dict[str, Any]:
        """Executes incremental or full synchronization."""
        pass
