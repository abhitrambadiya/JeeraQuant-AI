"""
JeeraQuant AI — High-Performance Local FastAPI Application.
Agricultural Commodity Intelligence & 90-Day Price Forecasting Platform.
"""

import os
import logging
from contextlib import asynccontextmanager
from dotenv import load_dotenv
from fastapi import FastAPI

load_dotenv()
from fastapi.middleware.cors import CORSMiddleware
from backend.api.routes import health, markets, forecasts, models, training, backtests, data
from backend.jobs.scheduler import scheduler

# Configure structured application logger
os.makedirs("logs", exist_ok=True)
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s - %(message)s",
    handlers=[
        logging.FileHandler("logs/jeeraquant.log"),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger("jeeraquant.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing JeeraQuant AI local analytical engine...")
    scheduler.start()
    yield
    logger.info("Shutting down JeeraQuant AI...")
    scheduler.stop()


app = FastAPI(
    title="JeeraQuant AI — Commodity Forecasting Engine",
    description="Locally running, quantitative Indian Jeera (cumin) price intelligence and multi-horizon forecasting platform.",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan
)

# CORS Middleware to allow Next.js on port 3000 to interact seamlessly with local FastAPI on port 8000
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register route modules under /api
app.include_router(health.router, prefix="/api")
app.include_router(markets.router, prefix="/api")
app.include_router(forecasts.router, prefix="/api")
app.include_router(models.router, prefix="/api")
app.include_router(training.router, prefix="/api")
app.include_router(backtests.router, prefix="/api")
app.include_router(data.router, prefix="/api")


@app.get("/")
def root():
    return {
        "message": "JeeraQuant AI Forecasting Engine is running.",
        "documentation": "/docs",
        "health": "/api/health",
        "latest_forecast": "/api/forecasts/latest"
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.main:app", host="127.0.0.1", port=8000, reload=True)
