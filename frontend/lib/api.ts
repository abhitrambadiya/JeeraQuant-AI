/**
 * JeeraQuant AI — API Client Layer
 * Connects frontend dashboard directly to local FastAPI server on port 8000.
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";

export async function fetchApi<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const url = `${API_BASE}${endpoint}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
    // cache: "no-store",
  });
  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`API error ${res.status} on ${endpoint}: ${errorText}`);
  }
  return res.json();
}

export const api = {
  // System & Vitals
  getHealth: () => fetchApi<any>("/health"),
  getSystemStatus: () => fetchApi<any>("/system/status"),
  getSystemLogs: (lines = 50) => fetchApi<any>(`/system/logs?lines=${lines}`),

  // Markets & Prices
  getMarkets: () => fetchApi<any[]>("/markets"),
  getLatestPrice: (marketId = "unjha") => fetchApi<any>(`/prices/latest?market_id=${marketId}`),
  getHistoricalPrices: (marketId = "unjha", limit?: number) =>
    fetchApi<any[]>(limit ? `/prices/historical?market_id=${marketId}&limit=${limit}` : `/prices/historical?market_id=${marketId}`),
  getMarketIntelligence: () => fetchApi<any>("/market-intelligence"),

  // Forecasting
  getLatestForecast: (marketId = "unjha") => fetchApi<any>(`/forecasts/latest?market_id=${marketId}`),
  getForecastHistory: (marketId = "unjha") => fetchApi<any[]>(`/forecasts/history?market_id=${marketId}`),
  simulateScenario: (payload: {
    target_market: string;
    rainfall_pct_delta: number;
    arrival_pct_delta: number;
    export_demand_pct_delta: number;
  }) =>
    fetchApi<any>("/forecasts/scenario", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Models & Training
  getLeaderboard: () => fetchApi<any[]>("/models/leaderboard"),
  getModelDetails: (modelId: string) => fetchApi<any>(`/models/${modelId}`),
  promoteModel: (modelId: string) =>
    fetchApi<any>("/models/promote", {
      method: "POST",
      body: JSON.stringify({ model_id: modelId }),
    }),
  startTraining: (payload: {
    target_market: string;
    algorithms: string[];
    tune_optuna: boolean;
    optuna_trials: number;
  }) =>
    fetchApi<any>("/training/start", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getTrainingStatus: (jobId: string) => fetchApi<any>(`/training/status/${jobId}`),

  // Backtesting
  getLatestBacktest: () => fetchApi<any>("/backtests/latest"),
  listBacktests: () => fetchApi<any[]>("/backtests/runs"),

  // Data Explorer & Sources
  getDatasets: () => fetchApi<any[]>("/data/datasets"),
  getRecords: (datasetName = "mandi_prices", limit = 50, offset = 0, search = "") => {
    let q = `/data/records?dataset_name=${datasetName}&limit=${limit}&offset=${offset}`;
    if (search) q += `&search=${encodeURIComponent(search)}`;
    return fetchApi<any>(q);
  },
  getQualityReport: () => fetchApi<any>("/data/quality"),
  getDataSources: () => fetchApi<any[]>("/data/sources"),
  syncDataSources: () => fetchApi<any>("/data/sync", { method: "POST" }),
};
