"""
Pydantic Schemas for JeeraQuant AI FastAPI Endpoints.
Ensures strict typing, OpenAPI documentation generation, and robust request/response validation.
"""

from typing import List, Dict, Any, Optional
from datetime import date, datetime
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str = "healthy"
    version: str = "1.0.0"
    timestamp: datetime = Field(default_factory=datetime.now)
    database: str = "connected"
    hardware: Dict[str, Any]


class MarketItem(BaseModel):
    market_id: str
    name: str
    state: str
    state_code: Optional[str]
    district: str
    is_primary_benchmark: bool
    market_type: Optional[str]
    latitude: Optional[float]
    longitude: Optional[float]


class PriceObservation(BaseModel):
    id: str
    market_id: str
    trade_date: date
    modal_price: float
    min_price: Optional[float]
    max_price: Optional[float]
    arrival_quantity: Optional[float]
    source_name: str


class LatestPriceResponse(BaseModel):
    market_id: str
    market_name: str
    trade_date: date
    modal_price: float
    prev_modal_price: Optional[float]
    change_inr: float
    change_pct: float
    min_price: Optional[float]
    max_price: Optional[float]
    arrival_quantity: Optional[float]
    currency: str = "INR"
    unit: str = "quintal"


class ForecastHorizonValue(BaseModel):
    horizon_days: int
    target_date: date
    predicted_price: float
    p10: float
    p50: float
    p90: float
    expected_pct_change: float
    expected_direction: str


class ForecastResponse(BaseModel):
    forecast_run_id: str
    target_market: str
    forecast_origin: date
    current_price: float
    tomorrow: Optional[Dict[str, Any]] = None
    horizons: Dict[int, ForecastHorizonValue]
    daily_trajectory: List[Dict[str, Any]]
    model_weights: Dict[str, float]
    scenarios: Dict[str, Dict[int, float]]
    top_features: List[Dict[str, Any]]


class ScenarioRequest(BaseModel):
    target_market: str = "unjha"
    rainfall_pct_delta: float = 0.0 # e.g. -20% or +30%
    arrival_pct_delta: float = 0.0  # e.g. -15% or +20%
    export_demand_pct_delta: float = 0.0 # e.g. +25%


class TrainingJobRequest(BaseModel):
    target_market: str = "unjha"
    algorithms: List[str] = ["lightgbm", "catboost", "sarimax", "tft"]
    tune_optuna: bool = False
    optuna_trials: int = 15


class BacktestSummaryResponse(BaseModel):
    run_id: str
    model_id: str
    start_origin: date
    end_origin: date
    overall_mae: float
    overall_rmse: float
    overall_mape: float
    directional_accuracy: float
    coverage_80pct: float
    metrics_by_horizon: Dict[str, Any]
    metrics_by_season: Dict[str, Any]
