"use client";

import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  PageHeader,
  StatusPill,
  TableRegion,
  EmptyState,
} from "@/components/ui";
import { formatDate } from "@/lib/format";

interface ExperimentHistoryPageProps {
  models: any[];
  backtest: any;
}

export const ExperimentHistoryPage: React.FC<ExperimentHistoryPageProps> = ({
  models,
  backtest,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(
    models[0]?.model_id ?? null
  );

  const selectedRun =
    models.find((m) => m.model_id === selectedId) || models[0] || null;

  const horizonRows = selectedRun?.validation_metrics
    ? Object.entries(selectedRun.validation_metrics)
        .filter(([k]) => k.startsWith("horizon_"))
        .sort(([a], [b]) => Number(a.replace("horizon_", "")) - Number(b.replace("horizon_", "")))
        .map(([k, v]: any) => ({
          horizon: k.replace("horizon_", ""),
          samples: v?.n_samples ?? "—",
          lowPct:
            v?.p10_res !== undefined ? `-${(Math.abs(Number(v.p10_res)) * 100).toFixed(2)}%` : "—",
          highPct:
            v?.p90_res !== undefined ? `+${(Math.abs(Number(v.p90_res)) * 100).toFixed(2)}%` : "—",
        }))
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Saved runs"
        description="Inspect past training runs, their error bands by horizon, and where each model file is stored locally."
      />

      {!models.length ? (
        <EmptyState
          title="No saved runs yet"
          description="Trained model runs will appear here after you complete a training job."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Run list */}
          <section className="lg:col-span-1 rounded-xl border border-line bg-surface p-4 space-y-2">
            <h2 className="text-xs font-medium uppercase tracking-wider text-ink-muted px-1 pb-1">
              Runs ({models.length})
            </h2>
            <ul className="space-y-1.5">
              {models.map((m) => {
                const isSelected = selectedRun?.model_id === m.model_id;
                const isActive = m.status === "ACTIVE";
                return (
                  <li key={m.model_id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(m.model_id)}
                      aria-pressed={isSelected}
                      className={`w-full text-left rounded-lg border p-3 transition-colors ${
                        isSelected
                          ? "bg-brand-soft border-brand-line"
                          : "bg-surface border-line hover:bg-subtle/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink">
                          {m.algorithm}
                        </span>
                        <StatusPill tone={isActive ? "positive" : "neutral"}>
                          {isActive ? "Active" : m.status}
                        </StatusPill>
                      </div>
                      <div className="text-[11px] font-mono text-ink-muted mt-1 truncate">
                        {m.model_id}
                      </div>
                      <div className="flex justify-between text-[11px] text-ink-secondary mt-2 tabular-nums">
                        <span>{formatDate(m.trained_at)}</span>
                        <span>{m.training_duration_seconds}s</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Detail inspector */}
          <section className="lg:col-span-2 rounded-xl border border-line bg-surface p-5 md:p-6 space-y-5">
            {selectedRun && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-line">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-semibold text-ink">
                        {selectedRun.algorithm}
                      </h2>
                      <span className="text-xs font-mono text-ink-muted">
                        v{selectedRun.version}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-ink-muted mt-0.5">
                      {selectedRun.model_id}
                    </p>
                  </div>
                  <div className="text-xs text-ink-muted tabular-nums sm:text-right">
                    <div>Trained {formatDate(selectedRun.trained_at)}</div>
                    <div className="mt-0.5">Duration: {selectedRun.training_duration_seconds}s</div>
                  </div>
                </div>

                {backtest && (
                  <dl className="grid grid-cols-3 gap-4 text-sm">
                    <div>
                      <dt className="text-xs text-ink-muted">Ensemble error</dt>
                      <dd className="text-base font-semibold text-ink tabular-nums mt-0.5">
                        {backtest.overall_mape}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-muted">Direction right</dt>
                      <dd className="text-base font-semibold text-ink tabular-nums mt-0.5">
                        {backtest.directional_accuracy}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-muted">Runtime</dt>
                      <dd className="text-base font-semibold text-ink tabular-nums mt-0.5">
                        {selectedRun.training_duration_seconds}s
                      </dd>
                    </div>
                  </dl>
                )}

                {horizonRows.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-medium text-ink-secondary">
                      Residual error bounds by horizon (10th – 90th percentile)
                    </h3>
                    <TableRegion label="Run residual bounds by horizon">
                      <table className="w-full text-left text-xs border-collapse min-w-[360px]">
                        <thead className="bg-subtle text-ink-secondary font-medium border-b border-line">
                          <tr>
                            <th scope="col" className="py-2 px-3">Horizon</th>
                            <th scope="col" className="py-2 px-3 text-right">Samples</th>
                            <th scope="col" className="py-2 px-3 text-right">Lower bound</th>
                            <th scope="col" className="py-2 px-3 text-right">Upper bound</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {horizonRows.map((r) => (
                            <tr key={r.horizon} className="hover:bg-subtle/60">
                              <th scope="row" className="py-2 px-3 font-medium text-ink">
                                {r.horizon === "1" ? "1 day" : `${r.horizon} days`}
                              </th>
                              <td className="py-2 px-3 text-right text-ink-secondary tabular-nums">
                                {r.samples}
                              </td>
                              <td className="py-2 px-3 text-right text-ink-secondary tabular-nums">
                                {r.lowPct}
                              </td>
                              <td className="py-2 px-3 text-right text-ink-secondary tabular-nums">
                                {r.highPct}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </TableRegion>
                  </div>
                )}

                <div className="rounded-lg border border-line bg-subtle/60 px-3.5 py-2.5 text-xs">
                  <div className="text-ink-muted mb-0.5">Saved file path</div>
                  <code className="font-mono text-ink break-all">
                    {selectedRun.artifact_path}
                  </code>
                </div>

                <details className="clean-disclosure border-t border-line pt-3">
                  <summary className="flex items-center justify-between text-xs font-medium text-ink-secondary hover:text-ink">
                    <span>View raw metadata JSON</span>
                    <ChevronDown className="w-3.5 h-3.5 disclosure-chevron" aria-hidden="true" />
                  </summary>
                  <pre className="mt-3 p-3 rounded-lg border border-line bg-subtle/60 font-mono text-[11px] text-ink-secondary overflow-x-auto scroller">
                    {JSON.stringify(selectedRun.validation_metrics, null, 2)}
                  </pre>
                </details>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
