"use client";

import React, { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  PageHeader,
  SectionHeader,
  TableRegion,
  EmptyState,
} from "@/components/ui";
import { formatINR, formatDate, formatAxisRupee } from "@/lib/format";

interface BacktestingPageProps {
  backtest: any;
}

const BacktestTooltip: React.FC<any> = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2.5 text-xs shadow-sm space-y-1">
      <div className="font-medium text-ink">{formatDate(label)}</div>
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-ink-secondary">
          <span className="w-2 h-0.5 rounded-full bg-brand" aria-hidden="true" />
          Actual
        </span>
        <span className="font-semibold text-ink tabular-nums">{formatINR(row.actual)}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-ink-secondary">
          <span className="w-2 h-0.5 rounded-full bg-forecast" aria-hidden="true" />
          Forecast
        </span>
        <span className="font-semibold text-ink tabular-nums">{formatINR(row.predicted)}</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-ink-muted">
        <span>Error</span>
        <span className="tabular-nums">
          {formatINR(Math.abs(row.actual - row.predicted))}
        </span>
      </div>
    </div>
  );
};

export const BacktestingPage: React.FC<BacktestingPageProps> = ({ backtest }) => {
  const availableHorizons = useMemo(() => {
    const m = backtest?.metrics_by_horizon || {};
    const keys = Object.keys(m).map(Number).filter((n) => !Number.isNaN(n));
    return keys.sort((a, b) => a - b);
  }, [backtest]);

  const [selectedHorizon, setSelectedHorizon] = useState<number>(30);
  const activeHorizon = availableHorizons.includes(selectedHorizon)
    ? selectedHorizon
    : availableHorizons[0] ?? 7;

  const horizonRows = useMemo(() => {
    const metricsByHorizon = backtest?.metrics_by_horizon || {};
    return Object.entries(metricsByHorizon)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([h, m]: any) => ({
        horizon: Number(h) === 1 ? "Tomorrow (1d)" : `${h} days`,
        mae: m.mae,
        rmse: m.rmse,
        smape: m.smape,
        dirAcc: m.directional_accuracy,
        coverage: m.coverage_80pct,
      }));
  }, [backtest]);

  const seasonRows = useMemo(() => {
    const metricsBySeason = backtest?.metrics_by_season || {};
    return Object.entries(metricsBySeason).map(([s, m]: any) => ({
      season: s,
      mae: m.mae,
      smape: m.smape,
      dirAcc: m.directional_accuracy,
      samples: m.n_samples,
    }));
  }, [backtest]);

  const chartPoints = useMemo(() => {
    const predictionsSample = backtest?.predictions_sample || [];
    const filtered = predictionsSample.filter(
      (p: any) => Number(p.horizon_days) === Number(activeHorizon)
    );
    return filtered.map((p: any) => ({
      date: String(p.target_date).slice(0, 10),
      actual: Number(p.actual_price),
      predicted: Number(p.predicted_price),
      range: [Number(p.p10), Number(p.p90)] as [number, number],
    }));
  }, [backtest, activeHorizon]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Past accuracy"
        description={
          backtest?.start_origin && backtest?.end_origin
            ? `How well past forecasts matched actual Unjha prices between ${formatDate(backtest.start_origin)} and ${formatDate(backtest.end_origin)}, using only data known at each date.`
            : "How well past forecasts matched actual prices using only data known at each date."
        }
      />

      {!backtest ? (
        <EmptyState
          title="No accuracy report available"
          description="Run the training pipeline to evaluate forecasts on historical walk-forward windows."
        />
      ) : (
        <>
          {/* Summary strip */}
          <section
            aria-label="Overall accuracy metrics"
            className="rounded-xl border border-line bg-surface grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-line overflow-hidden"
          >
            <div className="p-4 sm:p-5">
              <div className="text-xs text-ink-muted">Average error (MAE)</div>
              <div className="text-2xl font-semibold text-ink tabular-nums mt-1.5">
                {formatINR(backtest.overall_mae)}
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">Per quintal</div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs text-ink-muted">Large-error penalty (RMSE)</div>
              <div className="text-2xl font-semibold text-ink tabular-nums mt-1.5">
                {formatINR(backtest.overall_rmse)}
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">Weights big misses higher</div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs text-ink-muted">Typical % error</div>
              <div className="text-2xl font-semibold text-ink tabular-nums mt-1.5">
                {backtest.overall_mape}%
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">Symmetric average</div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs text-ink-muted">Direction right</div>
              <div className="text-2xl font-semibold text-ink tabular-nums mt-1.5">
                {backtest.directional_accuracy}%
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">Correct up/down calls</div>
            </div>
            <div className="p-4 sm:p-5 col-span-2 sm:col-span-1">
              <div className="text-xs text-ink-muted">Inside 80% range</div>
              <div className="text-2xl font-semibold text-ink tabular-nums mt-1.5">
                {backtest.coverage_80pct}%
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">Target is ~80%</div>
            </div>
          </section>

          {/* Actual vs Predicted filtered by horizon */}
          <section className="rounded-xl border border-line bg-surface p-5 md:p-6 space-y-4">
            <SectionHeader
              title="Actual vs forecast price"
              description={`Comparing real spot prices with forecasts made ${activeHorizon === 1 ? "1 day" : `${activeHorizon} days`} earlier.`}
              actions={
                availableHorizons.length > 0 && (
                  <div
                    role="group"
                    aria-label="Select forecast horizon"
                    className="inline-flex flex-wrap items-center rounded-lg bg-subtle p-0.5 border border-line"
                  >
                    {availableHorizons.map((h) => {
                      const active = h === activeHorizon;
                      return (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setSelectedHorizon(h)}
                          aria-pressed={active}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                            active
                              ? "bg-surface text-ink border border-line shadow-xs"
                              : "text-ink-muted hover:text-ink border border-transparent"
                          }`}
                        >
                          {h}d
                        </button>
                      );
                    })}
                  </div>
                )
              }
            />

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-0.5 rounded-full bg-brand" aria-hidden="true" />
                Actual price
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 border-t-2 border-dashed border-forecast" aria-hidden="true" />
                Forecast made earlier
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-sm bg-forecast-soft border border-forecast-line" aria-hidden="true" />
                80% forecast range
              </span>
            </div>

            {chartPoints.length ? (
              <div className="h-[300px] sm:h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={chartPoints}
                    margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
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
                      minTickGap={38}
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
                    <Tooltip content={<BacktestTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="range"
                      stroke="none"
                      fill="var(--forecast-band)"
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="actual"
                      stroke="var(--brand)"
                      strokeWidth={2}
                      dot={{ r: 2.5, fill: "var(--brand)" }}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="predicted"
                      stroke="var(--forecast)"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                      dot={{ r: 2, fill: "var(--forecast)" }}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-xs text-ink-muted py-10 text-center">
                No sample points recorded for this horizon.
              </p>
            )}
          </section>

          {/* Breakdown tables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="space-y-3">
              <SectionHeader
                title="By forecast horizon"
                description="Errors naturally grow wider further into the future."
              />
              <TableRegion label="Accuracy breakdown by forecast horizon">
                <table className="w-full text-left text-sm border-collapse min-w-[440px]">
                  <thead className="bg-subtle text-xs font-medium text-ink-secondary border-b border-line">
                    <tr>
                      <th scope="col" className="py-2.5 px-4">Horizon</th>
                      <th scope="col" className="py-2.5 px-4 text-right">Avg error</th>
                      <th scope="col" className="py-2.5 px-4 text-right">% error</th>
                      <th scope="col" className="py-2.5 px-4 text-right">Direction</th>
                      <th scope="col" className="py-2.5 px-4 text-right">In range</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {horizonRows.map((r) => (
                      <tr key={r.horizon} className="hover:bg-subtle/60">
                        <th scope="row" className="py-2.5 px-4 font-medium text-ink">
                          {r.horizon}
                        </th>
                        <td className="py-2.5 px-4 text-right font-semibold text-ink tabular-nums">
                          {formatINR(r.mae)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-ink-secondary tabular-nums">
                          {r.smape}%
                        </td>
                        <td className="py-2.5 px-4 text-right text-ink-secondary tabular-nums">
                          {r.dirAcc}%
                        </td>
                        <td className="py-2.5 px-4 text-right text-ink-muted tabular-nums">
                          {r.coverage}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableRegion>
            </section>

            <section className="space-y-3">
              <SectionHeader
                title="By crop season"
                description="Performance during sowing, harvest, and off-season trading."
              />
              <TableRegion label="Accuracy breakdown by agricultural season">
                <table className="w-full text-left text-sm border-collapse min-w-[380px]">
                  <thead className="bg-subtle text-xs font-medium text-ink-secondary border-b border-line">
                    <tr>
                      <th scope="col" className="py-2.5 px-4">Season</th>
                      <th scope="col" className="py-2.5 px-4 text-right">Avg error</th>
                      <th scope="col" className="py-2.5 px-4 text-right">% error</th>
                      <th scope="col" className="py-2.5 px-4 text-right">Direction</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {seasonRows.map((r) => (
                      <tr key={r.season} className="hover:bg-subtle/60">
                        <th scope="row" className="py-2.5 px-4 font-medium text-ink">
                          {r.season}
                        </th>
                        <td className="py-2.5 px-4 text-right font-semibold text-ink tabular-nums">
                          {formatINR(r.mae)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-ink-secondary tabular-nums">
                          {r.smape}%
                        </td>
                        <td className="py-2.5 px-4 text-right text-ink-secondary tabular-nums">
                          {r.dirAcc}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableRegion>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
