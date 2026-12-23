"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Sidebar, PageId } from "@/components/Sidebar";
import { OverviewPage } from "@/components/pages/OverviewPage";
import { PriceForecastPage } from "@/components/pages/PriceForecastPage";
import { MarketIntelligencePage } from "@/components/pages/MarketIntelligencePage";
import { WeatherCropPage } from "@/components/pages/WeatherCropPage";
import { ModelLaboratoryPage } from "@/components/pages/ModelLaboratoryPage";
import { BacktestingPage } from "@/components/pages/BacktestingPage";
import { DataExplorerPage } from "@/components/pages/DataExplorerPage";
import { DataSourcesPage } from "@/components/pages/DataSourcesPage";
import { ExperimentHistoryPage } from "@/components/pages/ExperimentHistoryPage";
import { SettingsPage } from "@/components/pages/SettingsPage";
import { api } from "@/lib/api";

export default function DashboardHome() {
  const [activePage, setActivePage] = useState<PageId>("overview");
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [currentMarket, setCurrentMarket] = useState<string>("unjha");
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isOffline, setIsOffline] = useState<boolean>(false);

  const [markets, setMarkets] = useState<any[]>([]);
  const [latestPrice, setLatestPrice] = useState<any>(null);
  const [forecast, setForecast] = useState<any>(null);
  const [historicalPrices, setHistoricalPrices] = useState<any[]>([]);
  const [marketIntelligence, setMarketIntelligence] = useState<any>(null);
  const [models, setModels] = useState<any[]>([]);
  const [backtest, setBacktest] = useState<any>(null);
  const [datasets, setDatasets] = useState<any[]>([]);
  const [dataSources, setDataSources] = useState<any[]>([]);
  const [qualityReport, setQualityReport] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);
  const [systemStatus, setSystemStatus] = useState<any>(null);

  const loadData = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [
        mkts,
        lp,
        fc,
        hp,
        mi,
        mods,
        bt,
        dsets,
        srcs,
        qr,
        hlth,
        stat,
      ] = await Promise.allSettled([
        api.getMarkets(),
        api.getLatestPrice(currentMarket),
        api.getLatestForecast(currentMarket),
        api.getHistoricalPrices(currentMarket),
        api.getMarketIntelligence(),
        api.getLeaderboard(),
        api.getLatestBacktest(),
        api.getDatasets(),
        api.getDataSources(),
        api.getQualityReport(),
        api.getHealth(),
        api.getSystemStatus(),
      ]);

      const coreFailed = lp.status === "rejected" && fc.status === "rejected";
      setIsOffline(coreFailed);

      if (mkts.status === "fulfilled") setMarkets(mkts.value);
      if (lp.status === "fulfilled") setLatestPrice(lp.value);
      if (fc.status === "fulfilled") setForecast(fc.value);
      if (hp.status === "fulfilled") setHistoricalPrices(hp.value);
      if (mi.status === "fulfilled") setMarketIntelligence(mi.value);
      if (mods.status === "fulfilled") setModels(mods.value);
      if (bt.status === "fulfilled") setBacktest(bt.value);
      if (dsets.status === "fulfilled") setDatasets(dsets.value);
      if (srcs.status === "fulfilled") setDataSources(srcs.value);
      if (qr.status === "fulfilled") setQualityReport(qr.value);
      if (hlth.status === "fulfilled") setHealth(hlth.value);
      if (stat.status === "fulfilled") setSystemStatus(stat.value);
    } catch (e) {
      console.error("Dashboard data load error:", e);
      setIsOffline(true);
    } finally {
      setIsRefreshing(false);
    }
  }, [currentMarket]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const currentMarketInfo = markets.find((m) => m.market_id === currentMarket);

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <Navbar
        currentMarket={currentMarket}
        onSelectMarket={setCurrentMarket}
        markets={markets}
        systemStatus={systemStatus}
        onRefresh={loadData}
        isRefreshing={isRefreshing}
      />

      <div className="flex-1 flex min-w-0">
        <Sidebar
          activePage={activePage}
          onSelectPage={setActivePage}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed(!collapsed)}
        />

        <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 md:px-8 md:py-8">
          <div className="max-w-6xl mx-auto space-y-6">
            {isOffline && (
              <div
                role="status"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-sm"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-medium text-ink">Local API server is not reachable</p>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      Start the backend at <code className="font-mono">127.0.0.1:8000</code> (or run{" "}
                      <code className="font-mono">scripts/start_all.sh</code>) to load live mandi prices and forecasts.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={loadData}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-warning-line bg-surface text-xs font-medium text-ink hover:bg-subtle shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {activePage === "overview" && (
              <OverviewPage
                latestPrice={latestPrice}
                forecast={forecast}
                historicalPrices={historicalPrices}
                backtest={backtest}
                marketId={currentMarket}
                marketName={currentMarketInfo?.name}
                onNavigate={setActivePage}
              />
            )}

            {activePage === "forecast" && (
              <PriceForecastPage
                forecast={forecast}
                marketId={currentMarket}
                marketName={currentMarketInfo?.name}
              />
            )}

            {activePage === "market-intelligence" && (
              <MarketIntelligencePage intelligence={marketIntelligence} markets={markets} />
            )}

            {activePage === "weather-crop" && (
              <WeatherCropPage latestTradeDate={latestPrice?.trade_date} />
            )}

            {activePage === "model-lab" && (
              <ModelLaboratoryPage
                models={models}
                backtest={backtest}
                marketId={currentMarket}
                onRefreshModels={loadData}
              />
            )}

            {activePage === "backtesting" && <BacktestingPage backtest={backtest} />}

            {activePage === "data-explorer" && <DataExplorerPage datasets={datasets} />}

            {activePage === "data-sources" && (
              <DataSourcesPage
                sources={dataSources}
                qualityReport={qualityReport}
                onRefresh={loadData}
              />
            )}

            {activePage === "experiments" && (
              <ExperimentHistoryPage models={models} backtest={backtest} />
            )}

            {activePage === "settings" && <SettingsPage health={health} />}
          </div>
        </main>
      </div>
    </div>
  );
}
