"""
Market & Price Data Endpoints for JeeraQuant AI.
"""

from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Query
from backend.services.market_service import market_service
from backend.schemas.api_models import LatestPriceResponse

router = APIRouter(tags=["Markets & Prices"])


@router.get("/markets")
def get_markets() -> List[Dict[str, Any]]:
    return market_service.get_markets()


@router.get("/prices/latest")
def get_latest_price(market_id: str = Query("unjha", description="Market ID e.g. unjha, rajkot, jodhpur")) -> Dict[str, Any]:
    return market_service.get_latest_price(market_id)


@router.get("/prices/historical")
def get_historical_prices(
    market_id: str = Query("unjha", description="Market identifier"),
    start_date: Optional[str] = Query(None, description="Start date YYYY-MM-DD"),
    end_date: Optional[str] = Query(None, description="End date YYYY-MM-DD"),
    limit: Optional[int] = Query(None, description="Max rows to return (None for all data)")
) -> List[Dict[str, Any]]:
    return market_service.get_historical_prices(market_id, start_date, end_date, limit)


@router.get("/market-intelligence")
def get_market_intelligence() -> Dict[str, Any]:
    return market_service.get_market_intelligence()
