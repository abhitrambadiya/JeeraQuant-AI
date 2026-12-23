"""
Model Registry & Promotion Endpoints.
"""

from typing import List, Dict, Any
from fastapi import APIRouter, HTTPException, Query, Body
from backend.services.training_service import training_service
from backend.core.database import db_manager
import json

router = APIRouter(tags=["Model Management"])


@router.get("/models/leaderboard")
def get_leaderboard() -> List[Dict[str, Any]]:
    return training_service.get_models_leaderboard()


@router.get("/models/{model_id}")
def get_model_details(model_id: str) -> Dict[str, Any]:
    con = db_manager.get_connection()
    try:
        row = con.execute("SELECT * FROM model_registry WHERE model_id = ?", (model_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Model {model_id} not found")
        cols = [d[0] for d in con.description]
        d = dict(zip(cols, row))
        # Parse JSON fields
        for jf in ["hyperparameters_json", "validation_metrics_json", "test_metrics_json"]:
            if d.get(jf):
                try:
                    d[jf] = json.loads(d[jf])
                except Exception:
                    pass
        for tf in ["trained_at", "promoted_at"]:
            if d.get(tf):
                d[tf] = str(d[tf])
        return d
    finally:
        con.close()


@router.post("/models/promote")
def promote_model(payload: Dict[str, str] = Body(...)) -> Dict[str, Any]:
    model_id = payload.get("model_id")
    if not model_id:
        raise HTTPException(status_code=400, detail="model_id required")
    try:
        return training_service.promote_model(model_id)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/experiments")
def get_experiments() -> List[Dict[str, Any]]:
    return training_service.get_models_leaderboard()
