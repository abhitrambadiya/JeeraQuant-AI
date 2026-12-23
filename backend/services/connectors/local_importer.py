"""
Local File Importer for JeeraQuant AI.
Supports CSV, Excel (XLSX), and JSON ingestion with schema auto-detection, preview, and validation.
"""

import os
import json
import logging
import pandas as pd
from datetime import datetime
from typing import Dict, Any, List, Optional
from backend.core.database import db_manager

logger = logging.getLogger("jeeraquant.importer")


class LocalFileImporter:
    REQUIRED_PRICE_COLS = ["date", "modal_price"]
    OPTIONAL_COLS = ["market", "min_price", "max_price", "arrivals", "commodity"]

    def __init__(self, imports_dir: str = "data/imports"):
        self.imports_dir = imports_dir
        os.makedirs(imports_dir, exist_ok=True)

    def preview_file(self, filepath: str) -> Dict[str, Any]:
        """Reads first 10 rows and returns schema preview, detected columns, and row count."""
        if not os.path.exists(filepath):
            raise FileNotFoundError(f"File not found: {filepath}")

        ext = os.path.splitext(filepath)[1].lower()
        if ext == ".csv":
            df = pd.read_csv(filepath, nrows=10)
            # count total rows
            total_rows = sum(1 for _ in open(filepath, 'r', encoding='utf-8', errors='ignore')) - 1
        elif ext in [".xlsx", ".xls"]:
            df = pd.read_excel(filepath, nrows=10)
            total_rows = len(pd.read_excel(filepath))
        elif ext == ".json":
            with open(filepath, "r", encoding="utf-8") as f:
                data = json.load(f)
            df = pd.DataFrame(data[:10] if isinstance(data, list) else [data])
            total_rows = len(data) if isinstance(data, list) else 1
        else:
            raise ValueError(f"Unsupported file format: {ext}")

        # Column mapping detection
        col_map = {}
        for c in df.columns:
            c_clean = str(c).strip().lower().replace(" ", "_")
            if any(k in c_clean for k in ["date", "trade_date", "arrival_date"]):
                col_map["date"] = c
            elif any(k in c_clean for k in ["modal", "price", "spot"]):
                col_map["modal_price"] = c
            elif any(k in c_clean for k in ["min"]):
                col_map["min_price"] = c
            elif any(k in c_clean for k in ["max"]):
                col_map["max_price"] = c
            elif any(k in c_clean for k in ["arrival", "volume", "qty"]):
                col_map["arrivals"] = c
            elif any(k in c_clean for k in ["market", "mandi"]):
                col_map["market"] = c

        return {
            "filepath": filepath,
            "filename": os.path.basename(filepath),
            "total_rows": total_rows,
            "columns": list(df.columns),
            "detected_mapping": col_map,
            "preview_rows": df.fillna("").to_dict(orient="records")
        }

    def import_price_file(
        self,
        filepath: str,
        market_id: str = "unjha",
        date_col: str = "date",
        price_col: str = "modal_price",
        min_price_col: Optional[str] = None,
        max_price_col: Optional[str] = None,
        arrivals_col: Optional[str] = None,
        unit: str = "quintal",
        source_name: str = "LOCAL_IMPORT"
    ) -> Dict[str, Any]:
        """Imports and persists file into mandi_prices."""
        ext = os.path.splitext(filepath)[1].lower()
        if ext == ".csv":
            df = pd.read_csv(filepath)
        elif ext in [".xlsx", ".xls"]:
            df = pd.read_excel(filepath)
        elif ext == ".json":
            df = pd.read_json(filepath)
        else:
            raise ValueError(f"Unsupported format: {ext}")

        if date_col not in df.columns or price_col not in df.columns:
            raise ValueError(f"Missing mandatory columns: {date_col} or {price_col}")

        # Unit scaling (e.g., if prices are given per kg, multiply by 100 for quintal)
        unit_multiplier = 100.0 if unit.lower() in ["kg", "kilogram"] else 1.0

        records = []
        for _, row in df.iterrows():
            try:
                raw_d = row[date_col]
                t_date = pd.to_datetime(raw_d).strftime("%Y-%m-%d")
                modal_val = float(row[price_col]) * unit_multiplier
                min_val = float(row[min_price_col]) * unit_multiplier if min_price_col and min_price_col in row and pd.notna(row[min_price_col]) else modal_val * 0.96
                max_val = float(row[max_price_col]) * unit_multiplier if max_price_col and max_price_col in row and pd.notna(row[max_price_col]) else modal_val * 1.04
                arr_val = float(row[arrivals_col]) if arrivals_col and arrivals_col in row and pd.notna(row[arrivals_col]) else 0.0

                records.append({
                    "market_id": market_id,
                    "trade_date": t_date,
                    "modal_price": modal_val,
                    "min_price": min_val,
                    "max_price": max_val,
                    "arrival_quantity": arr_val,
                    "source_record_id": f"IMP_{os.path.basename(filepath)}_{t_date}"
                })
            except Exception as e:
                continue

        from backend.services.connectors.agmarknet import AgmarknetConnector
        agm = AgmarknetConnector()
        inserted = agm.ingest_records(records, source_tag=source_name)

        return {
            "status": "SUCCESS",
            "file": os.path.basename(filepath),
            "rows_read": len(df),
            "records_inserted": inserted,
            "market_id": market_id
        }
