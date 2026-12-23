"""
Training Job & Model Management Service for JeeraQuant AI.
Spawns background training workers, tracks real-time progress, queries model leaderboard,
and handles model promotion to Active status with confirmation guards.
"""

import os
import json
import logging
import threading
from datetime import datetime
from typing import Dict, Any, List, Optional
import pandas as pd
from backend.core.database import db_manager
from ml.training_pipeline import TrainingPipeline

logger = logging.getLogger("jeeraquant.training_service")


class TrainingService:
    def __init__(self):
        self.active_jobs: Dict[str, Dict[str, Any]] = {}
        self.lock = threading.Lock()

    def get_models_leaderboard(self) -> List[Dict[str, Any]]:
        con = db_manager.get_connection()
        try:
            df = con.execute("""
                SELECT model_id, algorithm, version, trained_at, training_duration_seconds,
                       status, validation_metrics_json, artifact_path
                FROM model_registry
                ORDER BY trained_at DESC
            """).fetchdf()

            records = []
            for _, row in df.iterrows():
                val_metrics = json.loads(row["validation_metrics_json"]) if row["validation_metrics_json"] else {}
                records.append({
                    "model_id": row["model_id"],
                    "algorithm": row["algorithm"],
                    "version": row["version"],
                    "trained_at": str(row["trained_at"]),
                    "training_duration_seconds": round(float(row["training_duration_seconds"]), 1) if pd.notna(row["training_duration_seconds"]) else 0.0,
                    "status": row["status"],
                    "validation_metrics": val_metrics,
                    "artifact_path": row["artifact_path"]
                })
            return records
        finally:
            con.close()

    def promote_model(self, model_id: str) -> Dict[str, Any]:
        """Promotes candidate model to Active status after archiving previous active model."""
        con = db_manager.get_connection()
        try:
            # Check target exists
            m = con.execute("SELECT model_id, algorithm FROM model_registry WHERE model_id = ?", (model_id,)).fetchone()
            if not m:
                raise ValueError(f"Model {model_id} not found in registry")

            # Demote existing active models for this algorithm
            con.execute("UPDATE model_registry SET status = 'VALIDATED' WHERE algorithm = ? AND status = 'ACTIVE'", (m[1],))
            # Promote target model
            con.execute("UPDATE model_registry SET status = 'ACTIVE', promoted_at = CURRENT_TIMESTAMP WHERE model_id = ?", (model_id,))
            return {"status": "SUCCESS", "promoted_model_id": model_id, "algorithm": m[1]}
        finally:
            con.close()

    def start_training_job(
        self,
        target_market: str = "unjha",
        algorithms: List[str] = ["lightgbm", "catboost", "sarimax", "tft"],
        tune_optuna: bool = False,
        optuna_trials: int = 15
    ) -> str:
        job_id = f"JOB_{target_market}_{datetime.now().strftime('%Y%m%d_%H%M%S')}"

        with self.lock:
            self.active_jobs[job_id] = {
                "job_id": job_id,
                "status": "RUNNING",
                "target_market": target_market,
                "started_at": datetime.now().isoformat(),
                "progress_pct": 10,
                "stage": "Preparing Feature Engineering Pipeline",
                "logs": [f"[{datetime.now().strftime('%H:%M:%S')}] Training job initialized for {target_market}."]
            }

        def worker():
            try:
                with self.lock:
                    self.active_jobs[job_id]["stage"] = "Training models and walk-forward backtesting..."
                    self.active_jobs[job_id]["progress_pct"] = 35
                    self.active_jobs[job_id]["logs"].append(f"[{datetime.now().strftime('%H:%M:%S')}] Training models ({', '.join(algorithms)})...")

                tp = TrainingPipeline(target_market)
                res = tp.run_full_pipeline(tune_optuna=tune_optuna, optuna_trials=optuna_trials)

                with self.lock:
                    self.active_jobs[job_id]["status"] = "COMPLETED"
                    self.active_jobs[job_id]["progress_pct"] = 100
                    self.active_jobs[job_id]["stage"] = "Completed successfully"
                    self.active_jobs[job_id]["completed_at"] = datetime.now().isoformat()
                    self.active_jobs[job_id]["result"] = {
                        "forecast_run_id": res["forecast_run_id"],
                        "latest_price": res["latest_price"],
                        "overall_mae": res["backtest_summary"]["mae"]
                    }
                    self.active_jobs[job_id]["logs"].append(f"[{datetime.now().strftime('%H:%M:%S')}] Model artifacts and 90-day forecast persisted.")
            except Exception as e:
                logger.error(f"Training worker error: {e}")
                with self.lock:
                    self.active_jobs[job_id]["status"] = "FAILED"
                    self.active_jobs[job_id]["error"] = str(e)
                    self.active_jobs[job_id]["logs"].append(f"[{datetime.now().strftime('%H:%M:%S')}] FAILED: {e}")

        thread = threading.Thread(target=worker, daemon=True)
        thread.start()
        return job_id

    def get_job_status(self, job_id: str) -> Dict[str, Any]:
        with self.lock:
            if job_id in self.active_jobs:
                return self.active_jobs[job_id]
        return {"job_id": job_id, "status": "NOT_FOUND"}


training_service = TrainingService()
