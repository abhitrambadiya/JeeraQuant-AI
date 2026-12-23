"use client";

import React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  PageHeader,
  SectionHeader,
  StatusPill,
  TableRegion,
} from "@/components/ui";
import { getCropStageIndex } from "@/lib/format";

interface WeatherCropPageProps {
  latestTradeDate?: string | null;
}

const CROP_STAGES = [
  {
    stage: "Sowing",
    months: "Oct – Nov",
    condition: "Moderate temps (20–25°C) & moist soil",
    impact: "Good emergence sets the base for planted acreage.",
  },
  {
    stage: "Vegetative growth",
    months: "Dec",
    condition: "Cool, dry winter nights",
    impact: "Low humidity helps suppress blight and fungal pressure.",
  },
  {
    stage: "Flowering & seed filling",
    months: "Jan",
    condition: "Clear skies — critical yield window",
    impact: "Cloudy skies or unseasonal rain quickly push prices higher.",
  },
  {
    stage: "Harvest",
    months: "Feb",
    condition: "Warm, dry weather",
    impact: "Dry conditions preserve seed aroma, color, and oil content.",
  },
  {
    stage: "Peak mandi arrivals",
    months: "Mar – May",
    condition: "Fresh crop enters yards",
    impact: "Higher supply in Unjha and Rajasthan typically softens prices.",
  },
];

const REGIONAL_BELTS = [
  {
    region: "North Gujarat",
    districts: "Patan, Mehsana, Banaskantha",
    coords: "23.80° N, 72.39° E",
    rainfall90d: "112 mm",
    heatStressDays: "4 days >36°C",
    soil: "Well-drained sandy loam",
    riskLabel: "Favorable",
    riskTone: "positive" as const,
  },
  {
    region: "Western Rajasthan",
    districts: "Nagaur, Jodhpur, Jalore",
    coords: "26.24° N, 73.02° E",
    rainfall90d: "78 mm",
    heatStressDays: "7 days >36°C",
    soil: "Arid sandy soil",
    riskLabel: "Watch heat",
    riskTone: "warning" as const,
  },
];

const APY_STATS = [
  { state: "Gujarat", year: "2023–24", area: 3.85, production: 2.95, yieldKgHa: 766 },
  { state: "Rajasthan", year: "2023–24", area: 5.62, production: 3.48, yieldKgHa: 619 },
  { state: "Gujarat", year: "2024–25 (Est.)", area: 4.10, production: 3.20, yieldKgHa: 780 },
  { state: "Rajasthan", year: "2024–25 (Est.)", area: 5.80, production: 3.65, yieldKgHa: 629 },
];

const PROD_CHART = [
  { season: "2023–24", Gujarat: 2.95, Rajasthan: 3.48 },
  { season: "2024–25 (Est.)", Gujarat: 3.20, Rajasthan: 3.65 },
];

export const WeatherCropPage: React.FC<WeatherCropPageProps> = ({ latestTradeDate }) => {
  const currentStageIdx = getCropStageIndex(latestTradeDate);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Crop calendar"
        description="Annual Indian cumin growing cycle, key growing belts, and state-level production reference figures."
      />

      {/* Visual 5-stage crop timeline */}
      <section className="rounded-xl border border-line bg-surface p-5 md:p-6 space-y-4">
        <SectionHeader
          title="Growing season timeline"
          description="Cumin is a winter (rabi) crop highly sensitive to humidity and unseasonal rain during flowering."
        />

        <ol className="grid grid-cols-1 md:grid-cols-5 gap-3 pt-1">
          {CROP_STAGES.map((c, idx) => {
            const isCurrent = idx === currentStageIdx;
            return (
              <li
                key={c.stage}
                className={`rounded-lg border p-3.5 flex flex-col gap-2 ${
                  isCurrent
                    ? "bg-brand-soft border-brand-line"
                    : "bg-subtle/50 border-line"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-ink-muted tabular-nums">
                    {c.months}
                  </span>
                  {isCurrent && <StatusPill tone="brand">Current</StatusPill>}
                </div>
                <div className="text-sm font-semibold text-ink">{c.stage}</div>
                <p className="text-xs text-ink-secondary leading-relaxed">{c.impact}</p>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Regional growing belts */}
      <section className="space-y-3">
        <SectionHeader
          title="Main growing belts"
          description="Reference seasonal profile for Gujarat and Rajasthan (NASA POWER & Open-Meteo archive)."
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {REGIONAL_BELTS.map((b) => (
            <article
              key={b.region}
              className="rounded-xl border border-line bg-surface p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-ink">{b.region}</h3>
                  <p className="text-xs text-ink-muted mt-0.5">{b.districts}</p>
                </div>
                <StatusPill tone={b.riskTone}>{b.riskLabel}</StatusPill>
              </div>
              <dl className="grid grid-cols-2 gap-4 pt-3 border-t border-line text-sm">
                <div>
                  <dt className="text-xs text-ink-muted">90-day rainfall</dt>
                  <dd className="font-semibold text-ink tabular-nums mt-0.5">
                    {b.rainfall90d}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">Heat stress days</dt>
                  <dd className="font-semibold text-ink tabular-nums mt-0.5">
                    {b.heatStressDays}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">Soil type</dt>
                  <dd className="text-xs text-ink-secondary mt-0.5">{b.soil}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">Coordinates</dt>
                  <dd className="text-xs font-mono text-ink-muted mt-0.5">{b.coords}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      {/* Production chart & table */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <section className="lg:col-span-2 rounded-xl border border-line bg-surface p-5 space-y-3">
          <SectionHeader
            title="Production share"
            description="Lakh tonnes by state."
          />
          <div className="flex items-center gap-4 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-brand" aria-hidden="true" />
              Gujarat
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-forecast" aria-hidden="true" />
              Rajasthan
            </span>
          </div>
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={PROD_CHART} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="season"
                  stroke="var(--chart-axis)"
                  tickLine={false}
                  axisLine={{ stroke: "var(--line)" }}
                  fontSize={11}
                />
                <YAxis
                  stroke="var(--chart-axis)"
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  width={34}
                />
                <Tooltip
                  cursor={{ fill: "var(--subtle)" }}
                  contentStyle={{
                    backgroundColor: "var(--surface)",
                    border: "1px solid var(--line)",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "var(--ink)",
                  }}
                />
                <Bar dataKey="Gujarat" fill="var(--brand)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Rajasthan" fill="var(--forecast)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-3 space-y-3">
          <SectionHeader
            title="Acreage, production & yield"
            description="Gujarat and Rajasthan account for over 99% of India's cumin output (DES reference)."
          />
          <TableRegion label="State cumin production figures">
            <table className="w-full text-left text-sm border-collapse min-w-[460px]">
              <thead className="bg-subtle text-xs font-medium text-ink-secondary border-b border-line">
                <tr>
                  <th scope="col" className="py-2.5 px-4">State</th>
                  <th scope="col" className="py-2.5 px-4">Crop year</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Area (L ha)</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Output (L t)</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Yield (kg/ha)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {APY_STATS.map((s) => (
                  <tr key={`${s.state}-${s.year}`} className="hover:bg-subtle/60">
                    <th scope="row" className="py-3 px-4 font-medium text-ink">
                      {s.state}
                    </th>
                    <td className="py-3 px-4 text-ink-secondary tabular-nums">{s.year}</td>
                    <td className="py-3 px-4 text-right text-ink-secondary tabular-nums">
                      {s.area.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-ink tabular-nums">
                      {s.production.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right text-ink-secondary tabular-nums">
                      {s.yieldKgHa}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableRegion>
        </section>
      </div>
    </div>
  );
};
