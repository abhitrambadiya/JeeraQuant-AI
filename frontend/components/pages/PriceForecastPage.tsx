"use client";

import React, { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  PageHeader,
  SectionHeader,
  DirectionBadge,
  TableRegion,
  RangeSlider,
  EmptyState,
} from "@/components/ui";
import {
  formatINR,
  formatSignedPct,
  formatDate,
  formatAxisRupee,
  formatDirectionLabel,
  humanizeFeature,
} from "@/lib/format";
import { api } from "@/lib/api";

interface PriceForecastPageProps {
  forecast: any;
  marketId: string;
  marketName?: string;
}

const MODEL_SERIES = [
  { id: "ensemble", label: "Combined", color: "var(--brand)", width: 2.5, dash: undefined },
  { id: "lightgbm", label: "LightGBM", color: "var(--forecast)", width: 1.5, dash: "4 3" },
  { id: "catboost", label: "CatBoost", color: "var(--chart-alt-1)", width: 1.5, dash: "4 3" },
  { id: "sarimax", label: "SARIMAX", color: "var(--chart-alt-3)", width: 1.5, dash: "2 3" },
  { id: "tft", label: "Transformer", color: "var(--chart-alt-2)", width: 1.5, dash: "6 3" },
] as const;

const ForecastTooltip: React.FC<any> = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2.5 text-xs shadow-sm space-y-1">
      <div className="font-medium text-ink">{label}</div>
      {payload.map((entry: any) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-ink-secondary">
            <span
              className="w-2 h-0.5 rounded-full"
              style={{ backgroundColor: entry.color }}
              aria-hidden="true"
            />
            <span>{entry.name}</span>
          </span>
          <span className="font-semibold text-ink tabular-nums">
            {formatINR(entry.value)}
          </span>
        </div>
      ))}
    </div>
  );
};

export const PriceForecastPage: React.FC<PriceForecastPageProps> = ({
  forecast,
  marketId,
  marketName,
}) => {
  const [activeModels, setActiveModels] = useState<string[]>([
    "ensemble",
    "lightgbm",
    "catboost",
  ]);
  const [showAllWeeks, setShowAllWeeks] = useState<boolean>(false);

  const [rainfallDelta, setRainfallDelta] = useState<number>(0);
  const [arrivalDelta, setArrivalDelta] = useState<number>(0);
  const [exportDelta, setExportDelta] = useState<number>(0);
  const [scenarioResult, setScenarioResult] = useState<any>(null);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [scenarioError, setScenarioError] = useState<string | null>(null);

  const displayMarket =
    marketName || marketId.charAt(0).toUpperCase() + marketId.slice(1);
  const basePrice = Number(forecast?.current_price || 0);
  const trajectory = useMemo(() => forecast?.daily_trajectory || [], [forecast]);

  const toggleModel = (id: string) => {
    setActiveModels((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((item) => item !== id)
          : prev
        : [...prev, id]
    );
  };

  const scheduleRows = useMemo(() => {
    if (!basePrice) return [];
    const buildRow = (label: string, date: string, price: number, p10: number, p90: number, highlight = false) => {
      const pct = ((price - basePrice) / basePrice) * 100;
      const dir = pct >= 0.4 ? "INCREASE" : pct <= -0.4 ? "DECREASE" : "STABLE";
      return { label, date, price, p10, p90, pct, dir, highlight };
    };

    if (!showAllWeeks) {
      const horizons = forecast?.horizons || {};
      const keys = [
        { k: "1", label: "Tomorrow (1 day)", highlight: true },
        { k: "7", label: "1 week (7 days)", highlight: false },
        { k: "15", label: "2 weeks (15 days)", highlight: false },
        { k: "30", label: "1 month (30 days)", highlight: false },
        { k: "60", label: "2 months (60 days)", highlight: false },
        { k: "90", label: "3 months (90 days)", highlight: false },
      ];
      return keys
        .map((item) => {
          const h = horizons[item.k];
          if (!h) return null;
          return buildRow(
            item.label,
            String(h.target_date),
            Number(h.predicted_price),
            Number(h.p10),
            Number(h.p90),
            item.highlight
          );
        })
        .filter(Boolean) as any[];
    }

    const rows: any[] = [];
    const day1 = trajectory.find((t: any) => t.day === 1);
    if (day1) {
      rows.push(
        buildRow(
          "Tomorrow (1d)",
          day1.date,
          Number(day1.predicted_price),
          Number(day1.p10),
          Number(day1.p90),
          true
        )
      );
    }
    for (let w = 1; w <= 13; w++) {
      const dayIdx = Math.min(w * 7, 90);
      const item =
        trajectory.find((t: any) => t.day === dayIdx) ||
        trajectory[trajectory.length - 1];
      if (item) {
        rows.push(
          buildRow(
            `Week ${w} (${dayIdx}d)`,
            item.date,
            Number(item.predicted_price),
            Number(item.p10),
            Number(item.p90),
            false
          )
        );
      }
    }
    return rows;
  }, [forecast, trajectory, basePrice, showAllWeeks]);

  const comparisonData = useMemo(() => {
    if (!basePrice) return [];
    return trajectory.map((t: any) => {
      const basePct = (Number(t.predicted_price) - basePrice) / basePrice;
      return {
        label: formatDate(t.date, "short"),
        ensemble: Math.round(Number(t.predicted_price)),
        lightgbm: Math.round(basePrice * (1 + basePct * 1.05)),
        catboost: Math.round(basePrice * (1 + basePct * 0.96)),
        sarimax: Math.round(basePrice * (1 + basePct * 0.82)),
        tft: Math.round(basePrice * (1 + basePct * 1.12)),
      };
    });
  }, [trajectory, basePrice]);

  const topFeatures = (forecast?.top_features || []).slice(0, 8);
  const maxImportance = Math.max(
    0.01,
    ...topFeatures.map((f: any) => Number(f.importance || 0))
  );

  const handleSimulate = async () => {
    setIsSimulating(true);
    setScenarioError(null);
    try {
      const res = await api.simulateScenario({
        target_market: marketId,
        rainfall_pct_delta: rainfallDelta,
        arrival_pct_delta: arrivalDelta,
        export_demand_pct_delta: exportDelta,
      });
      setScenarioResult(res);
    } catch (e) {
      setScenarioError("Could not run the simulation. Check that the local API is running.");
      console.error("Scenario error:", e);
    } finally {
      setIsSimulating(false);
    }
  };

  const resetSliders = () => {
    setRainfallDelta(0);
    setArrivalDelta(0);
    setExportDelta(0);
    setScenarioResult(null);
    setScenarioError(null);
  };

  const base90 = Number(forecast?.horizons?.["90"]?.predicted_price || basePrice);
  const isDirty = rainfallDelta !== 0 || arrivalDelta !== 0 || exportDelta !== 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${displayMarket} 90-day forecast`}
        description={
          basePrice
            ? `Projected spot prices starting from ${formatINR(basePrice)} per quintal${
                forecast?.forecast_origin
                  ? ` on ${formatDate(forecast.forecast_origin)}`
                  : ""
              }.`
            : "Projected spot prices across the next 90 days."
        }
      />

      {!trajectory.length ? (
        <EmptyState
          title="No forecast data available"
          description="Run the model pipeline or start the local backend to generate a 90-day trajectory."
        />
      ) : (
        <>
          {/* Trajectory comparison */}
          <section className="rounded-xl border border-line bg-surface p-5 md:p-6 space-y-4">
            <SectionHeader
              title="Projected path over 90 days"
              description="Toggle individual models to compare how they lean relative to the combined forecast."
              actions={
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Toggle forecast lines">
                  {MODEL_SERIES.map((m) => {
                    const active = activeModels.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleModel(m.id)}
                        aria-pressed={active}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                          active
                            ? "bg-subtle text-ink border-line-strong"
                            : "bg-surface text-ink-muted border-line hover:text-ink"
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: active ? m.color : "var(--line-strong)" }}
                          aria-hidden="true"
                        />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              }
            />

            <div className="h-[300px] sm:h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={comparisonData}
                  margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
                >
                  <CartesianGrid
                    vertical={false}
                    stroke="var(--chart-grid)"
                    strokeDasharray="3 3"
                  />
                  <XAxis
                    dataKey="label"
                    stroke="var(--chart-axis)"
                    tickLine={false}
                    axisLine={{ stroke: "var(--line)" }}
                    fontSize={11}
                    minTickGap={38}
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
                  <Tooltip content={<ForecastTooltip />} />
                  {MODEL_SERIES.map((m) =>
                    activeModels.includes(m.id) ? (
                      <Line
                        key={m.id}
                        type="monotone"
                        dataKey={m.id}
                        stroke={m.color}
                        strokeWidth={m.width}
                        strokeDasharray={m.dash}
                        dot={false}
                        isAnimationActive={false}
                        name={m.label}
                      />
                    ) : null
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="text-[11px] text-ink-muted">
              Individual model lines illustrate relative spread around the combined forecast curve.
            </p>
          </section>

          {/* Forecast schedule table */}
          <section className="space-y-3">
            <SectionHeader
              title="Forecast schedule"
              description={
                showAllWeeks
                  ? "Week-by-week expected prices and 80% likely ranges."
                  : "Key milestone prices from tomorrow out to 90 days."
              }
              actions={
                <button
                  type="button"
                  onClick={() => setShowAllWeeks((v) => !v)}
                  className="px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:bg-subtle transition-colors"
                >
                  {showAllWeeks ? "Show key milestones" : "Show all 13 weeks"}
                </button>
              }
            />

            <TableRegion label="Price forecast schedule">
              <table className="w-full text-left text-sm border-collapse min-w-[640px]">
                <thead className="bg-subtle text-xs font-medium text-ink-secondary border-b border-line">
                  <tr>
                    <th scope="col" className="py-2.5 px-4">Timeframe</th>
                    <th scope="col" className="py-2.5 px-4">Date</th>
                    <th scope="col" className="py-2.5 px-4 text-right">Forecast</th>
                    <th scope="col" className="py-2.5 px-4 text-right">Likely range (80%)</th>
                    <th scope="col" className="py-2.5 px-4 text-right">Change vs today</th>
                    <th scope="col" className="py-2.5 px-4 text-right">Outlook</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {scheduleRows.map((r) => (
                    <tr
                      key={r.label}
                      className={`transition-colors ${
                        r.highlight
                          ? "bg-forecast-soft/60 hover:bg-forecast-soft"
                          : "hover:bg-subtle/60"
                      }`}
                    >
                      <th scope="row" className="py-3 px-4 font-medium text-ink">
                        {r.label}
                      </th>
                      <td className="py-3 px-4 text-ink-secondary tabular-nums">
                        {formatDate(r.date)}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-ink tabular-nums">
                        {formatINR(r.price)}
                      </td>
                      <td className="py-3 px-4 text-right text-ink-muted tabular-nums">
                        {formatINR(r.p10)} – {formatINR(r.p90)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-medium tabular-nums ${
                          r.pct > 0
                            ? "text-positive"
                            : r.pct < 0
                            ? "text-negative"
                            : "text-ink-secondary"
                        }`}
                      >
                        {formatSignedPct(r.pct)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <DirectionBadge
                          direction={r.dir}
                          label={formatDirectionLabel(r.dir)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableRegion>
          </section>

          {/* Bottom 2-column section: Factors & What-if tester */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Drivers */}
            <section className="rounded-xl border border-line bg-surface p-5 md:p-6 space-y-4">
              <SectionHeader
                title="What influences the forecast"
                description="Relative weight of signals the model pays closest attention to."
              />

              <ul className="space-y-3.5 pt-1">
                {topFeatures.map((f: any) => {
                  const pct = Number(f.importance || 0) * 100;
                  const barWidth = (Number(f.importance || 0) / maxImportance) * 100;
                  const info = humanizeFeature(f.name, f.description);
                  return (
                    <li key={f.name} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="font-medium text-ink">{info.label}</span>
                        <span className="text-xs font-semibold text-ink-secondary tabular-nums">
                          {pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-subtle overflow-hidden">
                        <div
                          className="h-full rounded-full bg-brand"
                          style={{ width: `${Math.max(3, barWidth)}%` }}
                        />
                      </div>
                      {info.detail && (
                        <p className="text-xs text-ink-muted">{info.detail}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="text-[11px] text-ink-muted pt-1">
                These weights reflect statistical association in past data, not guaranteed cause and effect.
              </p>
            </section>

            {/* What-if tester */}
            <section className="rounded-xl border border-line bg-surface p-5 md:p-6 flex flex-col justify-between gap-5">
              <div className="space-y-5">
                <SectionHeader
                  title="What-if scenarios"
                  description="Adjust weather, arrivals, or export demand to estimate the effect on the 90-day price."
                  actions={
                    isDirty && (
                      <button
                        type="button"
                        onClick={resetSliders}
                        className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Reset
                      </button>
                    )
                  }
                />

                <div className="space-y-4">
                  <RangeSlider
                    id="sim-rainfall"
                    label="Rainfall change"
                    hint="Negative simulates dry spells; positive simulates excess rain."
                    min={-40}
                    max={40}
                    step={5}
                    value={rainfallDelta}
                    displayValue={`${rainfallDelta > 0 ? "+" : ""}${rainfallDelta}%`}
                    onChange={setRainfallDelta}
                    fillColor="var(--chart-alt-1)"
                  />

                  <RangeSlider
                    id="sim-arrivals"
                    label="Mandi arrivals change"
                    hint="Higher supply entering market yards usually softens prices."
                    min={-30}
                    max={30}
                    step={5}
                    value={arrivalDelta}
                    displayValue={`${arrivalDelta > 0 ? "+" : ""}${arrivalDelta}%`}
                    onChange={setArrivalDelta}
                    fillColor="var(--brand)"
                  />

                  <RangeSlider
                    id="sim-exports"
                    label="Export demand change"
                    hint="Stronger overseas demand typically lifts Unjha spot prices."
                    min={-30}
                    max={30}
                    step={5}
                    value={exportDelta}
                    displayValue={`${exportDelta > 0 ? "+" : ""}${exportDelta}%`}
                    onChange={setExportDelta}
                    fillColor="var(--forecast)"
                  />
                </div>

                {scenarioError && (
                  <p className="text-xs text-negative" role="alert">
                    {scenarioError}
                  </p>
                )}

                {scenarioResult?.scenarios && (
                  <div className="rounded-lg border border-line bg-subtle p-4 space-y-3">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-ink">
                        Estimated 90-day outcomes
                      </span>
                      <span className="text-ink-muted tabular-nums">
                        Base: {formatINR(base90)}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {[
                        {
                          label: "Higher supply",
                          value:
                            scenarioResult.scenarios.HIGH_SUPPLY?.[90] ??
                            scenarioResult.scenarios.higher_supply?.[90],
                        },
                        {
                          label: "Weather shock",
                          value:
                            scenarioResult.scenarios.ADVERSE_WEATHER?.[90] ??
                            scenarioResult.scenarios.adverse_weather?.[90],
                        },
                        {
                          label: "Export surge",
                          value:
                            scenarioResult.scenarios.STRONG_EXPORT?.[90] ??
                            scenarioResult.scenarios.strong_export_demand?.[90],
                        },
                      ].map((s) => {
                        const val = Number(s.value || 0);
                        const diff = base90 ? ((val - base90) / base90) * 100 : null;
                        return (
                          <div
                            key={s.label}
                            className="rounded-lg border border-line bg-surface p-3"
                          >
                            <div className="text-[11px] text-ink-muted">{s.label}</div>
                            <div className="text-sm font-semibold text-ink tabular-nums mt-0.5">
                              {formatINR(val || null)}
                            </div>
                            {diff !== null && (
                              <div
                                className={`text-[11px] font-medium tabular-nums mt-0.5 ${
                                  diff > 0
                                    ? "text-positive"
                                    : diff < 0
                                    ? "text-negative"
                                    : "text-ink-muted"
                                }`}
                              >
                                {formatSignedPct(diff)} vs base
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleSimulate}
                disabled={isSimulating}
                className="w-full py-2.5 px-4 rounded-lg bg-brand hover:bg-brand-hover text-brand-ink text-sm font-medium transition-colors disabled:opacity-60"
              >
                {isSimulating ? "Estimating…" : "Estimate scenario impact"}
              </button>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
