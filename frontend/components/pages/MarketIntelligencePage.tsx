"use client";

import React from "react";
import {
  LineChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  PageHeader,
  SectionHeader,
  StatusPill,
  TableRegion,
  EmptyState,
} from "@/components/ui";
import {
  formatINR,
  formatSignedINR,
  formatDate,
  formatAxisRupee,
} from "@/lib/format";

interface MarketIntelligencePageProps {
  intelligence: any;
  markets: any[];
}

const SimpleChartTooltip: React.FC<any> = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-sm space-y-1">
      <div className="font-medium text-ink">{label}</div>
      {payload.map((entry: any) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4">
          <span className="text-ink-secondary">{entry.name}</span>
          <span className="font-semibold text-ink tabular-nums">
            {formatINR(entry.value)}
          </span>
        </div>
      ))}
    </div>
  );
};

export const MarketIntelligencePage: React.FC<MarketIntelligencePageProps> = ({
  intelligence,
}) => {
  const latestMarkets = intelligence?.latest_markets || [];
  const seasonality = intelligence?.seasonality_monthly || [];
  const yoy = intelligence?.yoy_trends || [];

  const maxArrival = Math.max(
    1,
    ...latestMarkets.map((m: any) => Number(m.arrival_quantity || 0))
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mandis & trends"
        description="Compare prices across Gujarat and Rajasthan cumin hubs, and see how prices move across seasons and years."
      />

      {/* Cross-market spreads */}
      <section className="space-y-3">
        <SectionHeader
          title="Regional price comparison"
          description="Unjha is the national benchmark. A negative gap means a mandi trades below Unjha; positive means above."
        />

        {latestMarkets.length ? (
          <TableRegion label="Regional mandi prices and spreads">
            <table className="w-full text-left text-sm border-collapse min-w-[640px]">
              <thead className="bg-subtle text-xs font-medium text-ink-secondary border-b border-line">
                <tr>
                  <th scope="col" className="py-2.5 px-4">Mandi</th>
                  <th scope="col" className="py-2.5 px-4">State</th>
                  <th scope="col" className="py-2.5 px-4">Date</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Modal price</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Gap vs Unjha</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Arrivals (qtl)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {latestMarkets.map((m: any) => {
                  const spread = Number(m.spread_vs_unjha || 0);
                  const isUnjha = m.market_id === "unjha";
                  const arrivals = Number(m.arrival_quantity || 0);
                  const state =
                    m.market_id.includes("jodhpur") ||
                    m.market_id.includes("nagaur") ||
                    m.market_id.includes("merta")
                      ? "Rajasthan"
                      : "Gujarat";
                  return (
                    <tr key={m.market_id} className="hover:bg-subtle/60 transition-colors">
                      <th scope="row" className="py-3 px-4 font-medium text-ink">
                        <div className="flex items-center gap-2">
                          <span>{m.market_name}</span>
                          {isUnjha && <StatusPill tone="brand">Benchmark</StatusPill>}
                        </div>
                      </th>
                      <td className="py-3 px-4 text-ink-secondary">{state}</td>
                      <td className="py-3 px-4 text-ink-muted tabular-nums">
                        {formatDate(m.trade_date)}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-ink tabular-nums">
                        {formatINR(m.modal_price)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-medium tabular-nums ${
                          isUnjha
                            ? "text-ink-muted"
                            : spread > 0
                            ? "text-positive"
                            : spread < 0
                            ? "text-negative"
                            : "text-ink-secondary"
                        }`}
                      >
                        {isUnjha ? "—" : formatSignedINR(spread)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <div className="hidden sm:block w-16 h-1.5 rounded-full bg-subtle overflow-hidden">
                            <div
                              className="h-full rounded-full bg-brand"
                              style={{ width: `${Math.max(4, (arrivals / maxArrival) * 100)}%` }}
                            />
                          </div>
                          <span className="text-ink-secondary tabular-nums w-14 text-right">
                            {Math.round(arrivals).toLocaleString("en-IN")}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableRegion>
        ) : (
          <EmptyState
            title="No mandi comparison data"
            description="Regional spreads will appear once the local backend is reachable."
          />
        )}
      </section>

      {/* Seasonality & YoY */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-xl border border-line bg-surface p-5 md:p-6 space-y-4">
          <SectionHeader
            title="Typical monthly price (Unjha)"
            description="Average modal price by month across all historical years. New harvest arrivals peak from March to May."
          />
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={seasonality}
                margin={{ top: 8, right: 8, left: 4, bottom: 4 }}
              >
                <CartesianGrid
                  vertical={false}
                  stroke="var(--chart-grid)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="month_name"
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
                  width={46}
                  tickFormatter={formatAxisRupee}
                />
                <Tooltip content={<SimpleChartTooltip />} cursor={{ fill: "var(--subtle)" }} />
                <Bar
                  dataKey="avg_price"
                  fill="var(--brand)"
                  radius={[4, 4, 0, 0]}
                  name="Average price"
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-line bg-surface p-5 md:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-ink tracking-tight">
              Yearly price range (2020–2026)
            </h2>
            <p className="text-xs text-ink-muted leading-relaxed">
              Shows the 2023 supply-squeeze peak (over ₹62,000/qtl) and later normalization.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted pt-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 rounded-full bg-negative" aria-hidden="true" />
                High
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 rounded-full bg-brand" aria-hidden="true" />
                Average
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 rounded-full bg-chart-alt-3" style={{ backgroundColor: "var(--chart-alt-3)" }} aria-hidden="true" />
                Low
              </span>
            </div>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={yoy} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                <CartesianGrid
                  vertical={false}
                  stroke="var(--chart-grid)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="year_num"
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
                  width={46}
                  tickFormatter={formatAxisRupee}
                />
                <Tooltip content={<SimpleChartTooltip />} />
                <Line
                  type="monotone"
                  dataKey="max_price"
                  stroke="var(--negative)"
                  strokeWidth={1.75}
                  dot={{ r: 2.5 }}
                  name="Yearly high"
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="avg_price"
                  stroke="var(--brand)"
                  strokeWidth={2.25}
                  dot={{ r: 3 }}
                  name="Yearly average"
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="min_price"
                  stroke="var(--chart-alt-3)"
                  strokeWidth={1.75}
                  dot={{ r: 2.5 }}
                  name="Yearly low"
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
};
