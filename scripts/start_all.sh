#!/usr/bin/env bash
# ==============================================================================
# JeeraQuant AI — Local Launch Script
# Launches FastAPI backend on port 8000 and Next.js frontend on port 3000.
# ==============================================================================

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

echo "============================================================"
echo " Starting JeeraQuant AI (JeeraProMax) Local System "
echo " Agricultural Commodity Intelligence & 90-Day Price Forecasting "
echo "============================================================"
echo " Project Directory: $PROJECT_ROOT"

cd "$PROJECT_ROOT"

# Ensure environment directories exist
mkdir -p logs data/raw data/bronze data/silver data/gold data/features models/checkpoints database

# Trap SIGINT and SIGTERM to kill child processes cleanly
cleanup() {
    echo ""
    echo "Shutting down JeeraQuant AI services..."
    kill $(jobs -p) 2>/dev/null || true
    echo "All local processes stopped."
    exit 0
}
trap cleanup SIGINT SIGTERM EXIT

# 1. Start FastAPI Backend on Port 8000
echo "[1/2] Launching Python FastAPI Analytical Backend on http://127.0.0.1:8000 ..."
python3 -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --log-level info &
BACKEND_PID=$!

# Wait for backend healthcheck
echo "Waiting for backend to bind to http://127.0.0.1:8000 ..."
for i in {1..20}; do
    if curl -s http://127.0.0.1:8000/api/health >/dev/null 2>&1; then
        echo " Backend is ONLINE and healthy!"
        break
    fi
    sleep 1
done

# 2. Start Next.js Frontend on Port 3000
echo "[2/2] Launching Next.js Bloomberg Terminal Dashboard on http://localhost:3000 ..."
cd "$PROJECT_ROOT/frontend"
npm run dev -- -p 3000 &
FRONTEND_PID=$!

echo ""
echo "============================================================"
echo " JeeraQuant AI is LIVE and READY locally: "
echo " Dashboard UI:       http://localhost:3000"
echo " Backend REST API:   http://127.0.0.1:8000"
echo " Interactive Docs:   http://127.0.0.1:8000/docs"
echo "============================================================"
echo " Press Ctrl+C at any time to terminate both servers."
echo ""

# Wait indefinitely
wait
