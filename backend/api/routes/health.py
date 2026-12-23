"""
System Health, Vitals, and Diagnostic Endpoints.
"""

import os
import psutil
import platform
from datetime import datetime
from typing import Dict, Any
from fastapi import APIRouter
from backend.core.database import db_manager

router = APIRouter(tags=["System"])


@router.get("/health")
def get_health() -> Dict[str, Any]:
    con = db_manager.get_connection()
    try:
        db_stat = "connected"
        row_cnt = con.execute("SELECT COUNT(*) FROM mandi_prices").fetchone()[0]
    except Exception as e:
        db_stat = f"error: {str(e)}"
        row_cnt = 0
    finally:
        con.close()

    # Hardware detection
    cpu_count = os.cpu_count() or 4
    mem = psutil.virtual_memory()

    # PyTorch acceleration check
    accel = "CPU"
    try:
        import torch
        if torch.backends.mps.is_available():
            accel = "Apple Silicon MPS"
        elif torch.cuda.is_available():
            accel = f"CUDA ({torch.cuda.get_device_name(0)})"
    except Exception:
        pass

    return {
        "status": "healthy",
        "product": "JeeraQuant AI",
        "version": "1.0.0",
        "timestamp": datetime.now().isoformat(),
        "database": {
            "status": db_stat,
            "engine": "DuckDB 1.5.6",
            "mandi_records": row_cnt
        },
        "hardware": {
            "platform": platform.platform(),
            "cpu_cores": cpu_count,
            "memory_total_gb": round(mem.total / (1024**3), 1),
            "memory_available_gb": round(mem.available / (1024**3), 1),
            "memory_usage_pct": mem.percent,
            "acceleration": accel
        }
    }


@router.get("/system/status")
def get_system_status() -> Dict[str, Any]:
    con = db_manager.get_connection()
    try:
        active_model = con.execute("SELECT model_id, algorithm, trained_at FROM model_registry WHERE status = 'ACTIVE' LIMIT 1").fetchone()
        latest_trade = con.execute("SELECT MAX(trade_date) FROM mandi_prices").fetchone()[0]
        latest_fc = con.execute("SELECT run_id, generated_at FROM forecast_runs ORDER BY generated_at DESC LIMIT 1").fetchone()

        return {
            "status": "ONLINE",
            "primary_market": "Unjha (Benchmark)",
            "data_freshness": str(latest_trade) if latest_trade else "No Data",
            "active_model": {
                "model_id": active_model[0] if active_model else "None",
                "algorithm": active_model[1] if active_model else "None",
                "trained_at": str(active_model[2]) if active_model else "None"
            },
            "latest_forecast": {
                "run_id": latest_fc[0] if latest_fc else "None",
                "generated_at": str(latest_fc[1]) if latest_fc else "None"
            }
        }
    finally:
        con.close()


@router.get("/system/logs")
def get_system_logs(lines: int = 50) -> Dict[str, Any]:
    log_file = "logs/jeeraquant.log"
    recent_logs = []
    if os.path.exists(log_file):
        with open(log_file, "r", encoding="utf-8", errors="ignore") as f:
            all_lines = f.readlines()
            recent_logs = [l.strip() for l in all_lines[-lines:]]
    return {
        "count": len(recent_logs),
        "logs": recent_logs
    }
