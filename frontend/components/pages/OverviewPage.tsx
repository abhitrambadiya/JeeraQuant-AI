"use client";

import React, { useMemo, useState } from "react";
import { ArrowRight, ChevronDown, Download } from "lucide-react";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import {
  PageHeader,
  SectionHeader,
  DirectionBadge,
  EmptyState,
} from "@/components/ui";
import {
  formatINR,
  formatSignedINR,
  formatSignedPct,
  formatDate,
  formatAxisRupee,
  formatDirectionLabel,
  getSeasonalPhase,
  formatModelName,
} from "@/lib/format";
import type { PageId } from "@/components/Sidebar";

interface OverviewPageProps {
  latestPrice: any;
  forecast: any;
  historicalPrices: any[];
  backtest: any;
  marketId: string;
  marketName?: string;
  onNavigate?: (page: PageId) => void;
}

type RangeKey = "1M" | "3M" | "6M" | "1Y" | "ALL";

interface ChartPoint {
  date: string;
  actual: number | null;
  forecast: number | null;
  range: [number, number] | null;
  p10: number | null;
  p90: number | null;
  isTomorrow?: boolean;
}

function buildForecastSummarySentence(
  currentPrice: number,
  tomorrow: any,
  h90: any
): string {
  if (!currentPrice || !tomorrow?.predicted_price) {
    return "Forecast summary will appear once market data loads.";
  }
  const tDir = (tomorrow.expected_direction || "STABLE").toUpperCase();
  const tText =
    tDir === "INCREASE"
      ? `edge up to ${formatINR(tomorrow.predicted_price)}`
      : tDir === "DECREASE"
      ? `dip to ${formatINR(tomorrow.predicted_price)}`
      : `stay steady near ${formatINR(tomorrow.predicted_price)}`;

  if (!h90?.predicted_price) {
    return `Tomorrow's spot price is expected to ${tText}.`;
  }
  const pct90 = ((h90.predicted_price - currentPrice) / currentPrice) * 100;
  const move90 =
    Math.abs(pct90) < 0.8
      ? `remain broadly flat around ${formatINR(h90.predicted_price)}`
      : pct90 > 0
      ? `rise roughly ${pct90.toFixed(1)}% toward ${formatINR(h90.predicted_price)}`
      : `ease roughly ${Math.abs(pct90).toFixed(1)}% toward ${formatINR(h90.predicted_price)}`;

  return `Price is expected to ${tText} tomorrow, and ${move90} over the next 90 days.`;
}

const OverviewTooltip: React.FC<any> = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  const row: ChartPoint | undefined = payload[0]?.payload;
  if (!row) return null;

  const isJunction = row.actual !== null && row.forecast !== null;

  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2.5 text-xs shadow-sm space-y-1">
      <div className="font-medium text-ink">{formatDate(label)}</div>
      {row.actual !== null && (
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-ink-secondary">
            <span className="w-2 h-0.5 rounded-full bg-brand" aria-hidden="true" />
            <span>{isJunction ? "Latest spot" : "Actual spot"}</span>
          </span>
          <span className="font-semibold text-ink tabular-nums">
            {formatINR(row.actual)}
          </span>
        </div>
      )}
      {row.forecast !== null && !isJunction && (
        <>
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-ink-secondary">
              <span className="w-2 h-0.5 rounded-full bg-forecast" aria-hidden="true" />
              <span>{row.isTomorrow ? "Tomorrow forecast" : "Forecast"}</span>
            </span>
            <span className="font-semibold text-ink tabular-nums">
              {formatINR(row.forecast)}
            </span>
          </div>
          {row.p10 !== null && row.p90 !== null && (
            <div className="flex items-center justify-between gap-4 text-ink-muted">
              <span>Likely range (80%)</span>
              <span className="tabular-nums">
                {formatINR(row.p10)} – {formatINR(row.p90)}
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const OverviewPage: React.FC<OverviewPageProps> = ({
  latestPrice,
  forecast,
  historicalPrices,
  backtest,
  marketId,
  marketName,
  onNavigate,
}) => {
  const [rangeFilter, setRangeFilter] = useState<RangeKey>("6M");
  const [showBand, setShowBand] = useState<boolean>(true);

  const displayMarket =
    marketName ||
    latestPrice?.market_name ||
    marketId.charAt(0).toUpperCase() + marketId.slice(1);

  const currentPrice = Number(latestPrice?.modal_price || forecast?.current_price || 0);
  const tradeDate = latestPrice?.trade_date || forecast?.forecast_origin;

  const tomorrow = forecast?.tomorrow || forecast?.horizons?.["1"] || null;
  const h30 = forecast?.horizons?.["30"] || null;
  const h90 = forecast?.horizons?.["90"] || null;

  const pctVsCurrent = (targetPrice?: number): number | null => {
    if (!currentPrice || !targetPrice) return null;
    return ((targetPrice - currentPrice) / currentPrice) * 100;
  };

  const chartData: ChartPoint[] = useMemo(() => {
    const hist: ChartPoint[] = (historicalPrices || []).map((p) => ({
      date: String(p.trade_date).slice(0, 10),
      actual: Number(p.modal_price),
      forecast: null,
      range: null,
      p10: null,
      p90: null,
    }));

    let sliced = hist;
    if (rangeFilter === "1M") sliced = hist.slice(-26);
    else if (rangeFilter === "3M") sliced = hist.slice(-78);
    else if (rangeFilter === "6M") sliced = hist.slice(-156);
    else if (rangeFilter === "1Y") sliced = hist.slice(-312);

    const out = sliced.map((pt) => ({ ...pt }));

    if (out.length > 0 && (forecast?.daily_trajectory?.length || 0) > 0) {
      const last = out[out.length - 1];
      if (last.actual !== null) {
        last.forecast = last.actual;
        last.range = [last.actual, last.actual];
      }
    }

    const proj: ChartPoint[] = (forecast?.daily_trajectory || []).map((t: any) => ({
      date: String(t.date).slice(0, 10),
      actual: null,
      forecast: Number(t.predicted_price),
      range: [Number(t.p10), Number(t.p90)],
      p10: Number(t.p10),
      p90: Number(t.p90),
      isTomorrow: t.day === 1,
    }));

    return [...out, ...proj];
  }, [historicalPrices, forecast, rangeFilter]);

  const forecastOrigin = forecast?.forecast_origin
    ? String(forecast.forecast_origin).slice(0, 10)
    : undefined;

  // Real 30-session arrivals total from loaded history
  const recent30Arrivals = useMemo(() => {
    const slice = (historicalPrices || []).slice(-30);
    if (!slice.length) return null;
    return slice.reduce((acc, p) => acc + Number(p.arrival_quantity || 0), 0);
  }, [historicalPrices]);

  const seasonal = getSeasonalPhase(tradeDate);
  const summarySentence = buildForecastSummarySentence(currentPrice, tomorrow, h90);

  const weightsEntries = Object.entries(forecast?.model_weights || {}) as [string, number][];

  const handleExportCSV = () => {
    const headers = "Date,ActualPrice,ForecastPrice,RangeLowP10,RangeHighP90\n";
    const rows = chartData
      .map(
        (r) =>
          `${r.date},${r.actual ?? ""},${r.forecast ?? ""},${r.p10 ?? ""},${r.p90 ?? ""}`
      )
      .join("\n");
    const blob = new Blob([headers + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `jeera_prices_${marketId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasData = chartData.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${displayMarket} jeera price`}
        description={`Spot modal price in ₹ per quintal${
          tradeDate ? ` · Last updated ${formatDate(tradeDate)}` : ""
        }.`}
      />

      {/* Unified summary strip — calm, single container with thin dividers */}
      <section
        aria-label="Key price figures"
        className="rounded-xl border border-line bg-surface grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-line overflow-hidden"
      >
        {/* Current Spot */}
        <div className="p-5 flex flex-col justify-between gap-3">
          <div className="text-xs font-medium text-ink-muted">Latest spot price</div>
          <div>
            <div className="text-[28px] leading-none font-semibold tracking-tight text-ink tabular-nums">
              {formatINR(currentPrice || null)}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              {latestPrice?.change_inr !== undefined && (
                <span
                  className={`font-medium tabular-nums ${
                    latestPrice.change_inr > 0
                      ? "text-positive"
                      : latestPrice.change_inr < 0
                      ? "text-negative"
                      : "text-ink-secondary"
                  }`}
                >
                  {formatSignedINR(latestPrice.change_inr)} (
                  {formatSignedPct(latestPrice.change_pct)})
                </span>
              )}
              <span className="text-ink-muted">vs prev. day</span>
            </div>
          </div>
          {latestPrice?.min_price && latestPrice?.max_price ? (
            <div className="text-xs text-ink-muted tabular-nums">
              Day range: {formatINR(latestPrice.min_price)} – {formatINR(latestPrice.max_price)}
            </div>
          ) : (
            <div className="text-xs text-ink-muted">Per 100 kg (quintal)</div>
          )}
        </div>

        {/* Tomorrow */}
        <div className="p-5 flex flex-col justify-between gap-3 sm:border-l lg:border-l-0 border-line">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-forecast inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-forecast" aria-hidden="true" />
              Tomorrow
            </span>
            {tomorrow?.target_date && (
              <span className="text-[11px] text-ink-muted tabular-nums">
                {formatDate(tomorrow.target_date, "short")}
              </span>
            )}
          </div>
          <div>
            <div className="text-[26px] leading-none font-semibold tracking-tight text-ink tabular-nums">
              {formatINR(tomorrow?.predicted_price)}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <DirectionBadge
                direction={tomorrow?.expected_direction}
                label={formatDirectionLabel(tomorrow?.expected_direction)}
              />
              {pctVsCurrent(tomorrow?.predicted_price) !== null && (
                <span className="text-xs text-ink-secondary tabular-nums">
                  {formatSignedPct(pctVsCurrent(tomorrow?.predicted_price))}
                </span>
              )}
            </div>
          </div>
          <div className="text-xs text-ink-muted tabular-nums">
            Range: {formatINR(tomorrow?.p10)} – {formatINR(tomorrow?.p90)}
          </div>
        </div>

        {/* 30 days */}
        <div className="p-5 flex flex-col justify-between gap-3 sm:border-t lg:border-t-0 border-line">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">30-day outlook</span>
            {h30?.target_date && (
              <span className="text-[11px] text-ink-muted tabular-nums">
                {formatDate(h30.target_date, "short")}
              </span>
            )}
          </div>
          <div>
            <div className="text-[26px] leading-none font-semibold tracking-tight text-ink tabular-nums">
              {formatINR(h30?.predicted_price)}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <DirectionBadge
                direction={h30?.expected_direction}
                label={formatDirectionLabel(h30?.expected_direction)}
              />
              {pctVsCurrent(h30?.predicted_price) !== null && (
                <span className="text-xs text-ink-secondary tabular-nums">
                  {formatSignedPct(pctVsCurrent(h30?.predicted_price))}
                </span>
              )}
            </div>
          </div>
          <div className="text-xs text-ink-muted tabular-nums">
            Range: {formatINR(h30?.p10)} – {formatINR(h30?.p90)}
          </div>
        </div>

        {/* 90 days */}
        <div className="p-5 flex flex-col justify-between gap-3 sm:border-t sm:border-l lg:border-t-0 lg:border-l-0 border-line">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">90-day outlook</span>
            {h90?.target_date && (
              <span className="text-[11px] text-ink-muted tabular-nums">
                {formatDate(h90.target_date, "short")}
              </span>
            )}
          </div>
          <div>
            <div className="text-[26px] leading-none font-semibold tracking-tight text-ink tabular-nums">
              {formatINR(h90?.predicted_price)}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <DirectionBadge
                direction={h90?.expected_direction}
                label={formatDirectionLabel(h90?.expected_direction)}
              />
              {pctVsCurrent(h90?.predicted_price) !== null && (
                <span className="text-xs text-ink-secondary tabular-nums">
                  {formatSignedPct(pctVsCurrent(h90?.predicted_price))}
                </span>
              )}
            </div>
          </div>
          <div className="text-xs text-ink-muted tabular-nums">
            Range: {formatINR(h90?.p10)} – {formatINR(h90?.p90)}
          </div>
        </div>
      </section>

      {/* Main Chart Card */}
      <section className="rounded-xl border border-line bg-surface p-5 md:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-ink tracking-tight">
              Price history and 90-day forecast
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-0.5 rounded-full bg-brand" aria-hidden="true" />
                Observed price
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3.5 border-t-2 border-dashed border-forecast"
                  aria-hidden="true"
                />
                Forecast
              </span>
              {showBand && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-3 h-2 rounded-sm bg-forecast-soft border border-forecast-line"
                    aria-hidden="true"
                  />
                  Likely 80% range
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Historical range"
              className="inline-flex items-center rounded-lg bg-subtle p-0.5 border border-line"
            >
              {(["1M", "3M", "6M", "1Y", "ALL"] as RangeKey[]).map((r) => {
                const active = rangeFilter === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRangeFilter(r)}
                    aria-pressed={active}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      active
                        ? "bg-surface text-ink shadow-xs border border-line"
                        : "text-ink-muted hover:text-ink border border-transparent"
                    }`}
                  >
                    {r === "ALL" ? "All" : r}
                  </button>
                );
              })}
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer select-none px-1">
              <input
                type="checkbox"
                checked={showBand}
                onChange={(e) => setShowBand(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-brand cursor-pointer"
              />
              <span>Show range</span>
            </label>

            <button
              type="button"
              onClick={handleExportCSV}
              disabled={!hasData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:bg-subtle disabled:opacity-50 transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {hasData ? (
          <div className="h-[340px] sm:h-[380px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 14, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid
                  vertical={false}
                  stroke="var(--chart-grid)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="date"
                  stroke="var(--chart-axis)"
                  tickLine={false}
                  axisLine={{ stroke: "var(--line)" }}
                  fontSize={11}
                  minTickGap={42}
                  tickFormatter={(val) => formatDate(val, "axis")}
                />
                <YAxis
                  stroke="var(--chart-axis)"
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  width={48}
                  domain={["auto", "auto"]}
                  tickFormatter={formatAxisRupee}
                />
                <Tooltip content={<OverviewTooltip />} />

                {showBand && (
                  <Area
                    type="monotone"
                    dataKey="range"
                    stroke="none"
                    fill="var(--forecast-band)"
                    isAnimationActive={false}
                    connectNulls={false}
                  />
                )}

                <Line
                  type="monotone"
                  dataKey="actual"
                  stroke="var(--brand)"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, fill: "var(--brand)", stroke: "var(--surface)", strokeWidth: 2 }}
                  isAnimationActive={false}
                  connectNulls={false}
                />

                <Line
                  type="monotone"
                  dataKey="forecast"
                  stroke="var(--forecast)"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  activeDot={{ r: 4, fill: "var(--forecast)", stroke: "var(--surface)", strokeWidth: 2 }}
                  isAnimationActive={false}
                  connectNulls={false}
                />

                {forecastOrigin && (
                  <ReferenceLine
                    x={forecastOrigin}
                    stroke="var(--line-strong)"
                    strokeDasharray="3 3"
                    label={{
                      value: "Latest",
                      fill: "var(--ink-muted)",
                      fontSize: 11,
                      position: "insideTopRight",
                    }}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyState
            title="No price history loaded yet"
            description="Once the local API returns mandi observations, the full historical trend and 90-day forecast will appear here."
          />
        )}
      </section>

      {/* Two clean, balanced context cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Market snapshot */}
        <section className="rounded-xl border border-line bg-surface p-5 md:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <SectionHeader title="Market snapshot" />
            <p className="text-sm text-ink-secondary leading-relaxed">
              {summarySentence}
            </p>
            <dl className="divide-y divide-line text-sm pt-1">
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-ink-muted">Latest arrivals</dt>
                <dd className="font-medium text-ink tabular-nums">
                  {latestPrice?.arrival_quantity
                    ? `${Math.round(latestPrice.arrival_quantity).toLocaleString("en-IN")} qtl`
                    : "—"}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-ink-muted">Last 30 trading days</dt>
                <dd className="font-medium text-ink tabular-nums">
                  {recent30Arrivals !== null
                    ? `${Math.round(recent30Arrivals).toLocaleString("en-IN")} qtl`
                    : "—"}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-ink-muted">Crop phase</dt>
                <dd className="font-medium text-ink text-right">{seasonal.stage}</dd>
              </div>
            </dl>
            <p className="text-xs text-ink-muted leading-relaxed">{seasonal.note}</p>
          </div>

          {onNavigate && (
            <div>
              <button
                type="button"
                onClick={() => onNavigate("forecast")}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
              >
                <span>Open full forecast & what-if tool</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </section>

        {/* Track record */}
        <section className="rounded-xl border border-line bg-surface p-5 md:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <SectionHeader
              title="How reliable is this forecast?"
              description={
                backtest?.start_origin && backtest?.end_origin
                  ? `Measured on unseen past dates (${formatDate(backtest.start_origin, "axis")} – ${formatDate(backtest.end_origin, "axis")}).`
                  : "Measured on historical out-of-sample tests."
              }
            />

            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 pt-2">
              <div>
                <dt className="text-xs text-ink-muted">Average error</dt>
                <dd className="text-xl font-semibold text-ink tabular-nums mt-0.5">
                  {backtest?.overall_mae ? `±${formatINR(backtest.overall_mae)}` : "—"}
                </dd>
                <p className="text-[11px] text-ink-muted mt-0.5">Per quintal across horizons</p>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Typical % error</dt>
                <dd className="text-xl font-semibold text-ink tabular-nums mt-0.5">
                  {backtest?.overall_mape ? `${backtest.overall_mape}%` : "—"}
                </dd>
                <p className="text-[11px] text-ink-muted mt-0.5">Symmetric average (sMAPE)</p>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Direction right</dt>
                <dd className="text-xl font-semibold text-ink tabular-nums mt-0.5">
                  {backtest?.directional_accuracy
                    ? `${Math.round(backtest.directional_accuracy)}%`
                    : "—"}
                </dd>
                <p className="text-[11px] text-ink-muted mt-0.5">Up vs down calls correct</p>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Inside 80% range</dt>
                <dd className="text-xl font-semibold text-ink tabular-nums mt-0.5">
                  {backtest?.coverage_80pct
                    ? `${Math.round(backtest.coverage_80pct)}%`
                    : "—"}
                </dd>
                <p className="text-[11px] text-ink-muted mt-0.5">Actuals within band</p>
              </div>
            </dl>
          </div>

          <div className="space-y-3">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate("backtesting")}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
              >
                <span>See past accuracy by horizon</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            {weightsEntries.length > 0 && (
              <details className="clean-disclosure border-t border-line pt-3">
                <summary className="flex items-center justify-between text-xs font-medium text-ink-secondary hover:text-ink">
                  <span>Show forecast model mix</span>
                  <ChevronDown className="w-3.5 h-3.5 disclosure-chevron" aria-hidden="true" />
                </summary>
                <div className="mt-3 space-y-2">
                  {weightsEntries.map(([name, w]) => (
                    <div key={name} className="flex items-center gap-3 text-xs">
                      <span className="w-36 text-ink-secondary truncate">
                        {formatModelName(name)}
                      </span>
                      <div className="flex-1 h-1.5 rounded-full bg-subtle overflow-hidden">
                        <div
                          className="h-full rounded-full bg-brand"
                          style={{ width: `${Math.max(2, Number(w) * 100)}%` }}
                        />
                      </div>
                      <span className="w-10 text-right font-medium text-ink tabular-nums">
                        {Math.round(Number(w) * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
