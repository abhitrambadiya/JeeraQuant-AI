"""
Training Lifecycle & Job Execution Endpoints.
"""

from typing import Dict, Any
from fastapi import APIRouter, HTTPException, Path
from backend.services.training_service import training_service
from backend.schemas.api_models import TrainingJobRequest

router = APIRouter(tags=["Training Laboratory"])


@router.post("/training/start")
def start_training(req: TrainingJobRequest) -> Dict[str, Any]:
    job_id = training_service.start_training_job(
        target_market=req.target_market,
        algorithms=req.algorithms,
        tune_optuna=req.tune_optuna,
        optuna_trials=req.optuna_trials
    )
    return {
        "status": "QUEUED",
        "job_id": job_id,
        "message": f"Training job started for market '{req.target_market}'."
    }


@router.get("/training/status/{job_id}")
def get_job_status(job_id: str = Path(..., description="Training job identifier")) -> Dict[str, Any]:
    status = training_service.get_job_status(job_id)
    if status.get("status") == "NOT_FOUND":
        raise HTTPException(status_code=404, detail="Job not found")
    return status
