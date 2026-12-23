"""
Forecast & Scenario Simulation Endpoints for JeeraQuant AI.
"""

from typing import Dict, Any, List
from fastapi import APIRouter, Query, HTTPException
from backend.services.forecast_service import forecast_service
from backend.schemas.api_models import ScenarioRequest
from backend.core.database import db_manager

router = APIRouter(tags=["Forecasting"])


@router.get("/forecasts/latest")
def get_latest_forecast(market_id: str = Query("unjha", description="Market identifier")) -> Dict[str, Any]:
    return forecast_service.get_latest_forecast(market_id)


@router.get("/forecasts/history")
def get_forecast_history(market_id: str = Query("unjha", description="Market identifier")) -> List[Dict[str, Any]]:
    con = db_manager.get_connection()
    try:
        df = con.execute("""
            SELECT run_id, model_id, generated_at, forecast_origin, target_market
            FROM forecast_runs
            WHERE target_market = ?
            ORDER BY generated_at DESC
            LIMIT 20
        """, (market_id.lower(),)).fetchdf()
        df["generated_at"] = df["generated_at"].astype(str)
        df["forecast_origin"] = df["forecast_origin"].astype(str)
        return df.to_dict(orient="records")
    finally:
        con.close()


@router.post("/forecasts/scenario")
def simulate_scenario(req: ScenarioRequest) -> Dict[str, Any]:
    return forecast_service.simulate_scenario(
        market_id=req.target_market,
        rainfall_pct_delta=req.rainfall_pct_delta,
        arrival_pct_delta=req.arrival_pct_delta,
        export_demand_pct_delta=req.export_demand_pct_delta
    )
