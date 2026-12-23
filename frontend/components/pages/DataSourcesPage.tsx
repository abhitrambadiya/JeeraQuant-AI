"use client";

import React, { useState } from "react";
import {
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  RefreshCw,
} from "lucide-react";
import { PageHeader, StatusPill, EmptyState } from "@/components/ui";
import { api } from "@/lib/api";

interface DataSourcesPageProps {
  sources: any[];
  qualityReport: any;
  onRefresh?: () => void;
}

export const DataSourcesPage: React.FC<DataSourcesPageProps> = ({
  sources,
  qualityReport,
  onRefresh,
}) => {
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<any>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const checks = qualityReport?.checks || [];
  const passedCount = checks.filter((c: any) => c.status === "PASSED").length;
  const overallStatus = qualityReport?.overall_quality_status || "EXCELLENT";

  const handleSyncNow = async () => {
    setIsSyncing(true);
    setSyncError(null);
    setSyncResult(null);
    try {
      const res = await api.syncDataSources();
      setSyncResult(res);
      onRefresh?.();
    } catch {
      setSyncError("Could not reach the local sync endpoint. Make sure the backend is running.");
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data sources"
        description="Where price, futures, weather, and trade data come from, plus automatic quality check results."
        actions={
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-brand-ink text-xs font-medium disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>{isSyncing ? "Syncing…" : "Sync now"}</span>
          </button>
        }
      />

      {syncError && (
        <div role="alert" className="rounded-lg border border-negative-line bg-negative-soft px-4 py-3 text-xs text-negative">
          {syncError}
        </div>
      )}

      {syncResult && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-xs space-y-1 ${
            syncResult.datagov?.status === "ERROR" || syncResult.open_meteo?.status === "ERROR"
              ? "border-negative-line bg-negative-soft text-negative"
              : syncResult.datagov?.status === "SKIPPED"
              ? "border-warning-line bg-warning-soft text-ink"
              : "border-positive-line bg-positive-soft text-ink"
          }`}
        >
          <p className="font-medium">
            Data.gov.in:{" "}
            {syncResult.datagov?.status === "SUCCESS"
              ? `Synced ${syncResult.datagov.records_inserted} mandi row(s)${syncResult.datagov.latest_date ? ` (latest: ${syncResult.datagov.latest_date})` : ""}.`
              : syncResult.datagov?.status === "SKIPPED"
              ? `Skipped — add DATAGOV_API_KEY to .env and click Sync now.`
              : `Error — ${syncResult.datagov?.error || "sync failed"}`}
          </p>
          <p className="text-ink-secondary">
            Open-Meteo weather:{" "}
            {syncResult.open_meteo?.status === "SUCCESS"
              ? `Added ${syncResult.open_meteo.records_inserted} row(s) (${syncResult.open_meteo.start_date} to ${syncResult.open_meteo.end_date}).`
              : syncResult.open_meteo?.status === "UP_TO_DATE"
              ? `Already up to date (${syncResult.open_meteo.end_date}).`
              : syncResult.open_meteo?.error || syncResult.open_meteo?.status}
          </p>
        </div>
      )}

      {/* Compact quality audit banner with collapsible detail */}
      <section className="rounded-xl border border-line bg-surface p-5">
        <details className="clean-disclosure">
          <summary className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {overallStatus === "NEEDS_ATTENTION" ? (
                <AlertTriangle className="w-5 h-5 text-warning shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-positive shrink-0" aria-hidden="true" />
              )}
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Automated data quality check
                </h2>
                <p className="text-xs text-ink-muted tabular-nums">
                  {checks.length
                    ? `${passedCount} of ${checks.length} checks passed`
                    : "Quality checks run locally against DuckDB tables."}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 self-start sm:self-center">
              <StatusPill
                tone={overallStatus === "NEEDS_ATTENTION" ? "warning" : "positive"}
              >
                {overallStatus.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c: string) => c.toUpperCase())}
              </StatusPill>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary">
                Details
                <ChevronDown className="w-3.5 h-3.5 disclosure-chevron" aria-hidden="true" />
              </span>
            </div>
          </summary>

          {checks.length > 0 && (
            <ul className="mt-4 pt-4 border-t border-line grid grid-cols-1 md:grid-cols-2 gap-3">
              {checks.map((c: any, i: number) => {
                const passed = c.status === "PASSED";
                return (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 text-xs rounded-lg bg-subtle/60 border border-line p-3"
                  >
                    {passed ? (
                      <CheckCircle2 className="w-4 h-4 text-positive shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-medium text-ink">{c.name}</div>
                      <div className="text-ink-muted">
                        {passed ? "Passed" : c.status}
                        {c.flagged_count > 0 ? ` · ${c.flagged_count} flagged` : ""}
                      </div>
                      {c.notes && <p className="text-ink-secondary">{c.notes}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </details>
      </section>

      {/* Provider cards */}
      {sources.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sources.map((src: any) => {
            const isConnected = src.status === "Connected";
            return (
              <article
                key={src.id}
                className="rounded-xl border border-line bg-surface p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">{src.name}</h3>
                    <StatusPill tone={isConnected ? "positive" : "warning"}>
                      {src.status}
                    </StatusPill>
                  </div>
                  <p className="text-xs font-medium text-brand">{src.category}</p>
                  <p className="text-xs text-ink-secondary leading-relaxed">{src.notes}</p>
                </div>

                <div className="space-y-3 pt-3 border-t border-line">
                  <dl className="space-y-1.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Coverage</dt>
                      <dd className="text-ink tabular-nums">{src.historical_period}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Records</dt>
                      <dd className="text-ink font-medium tabular-nums">
                        {Number(src.records_count).toLocaleString("en-IN")}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Freshness</dt>
                      <dd className="text-ink-secondary">{src.freshness}</dd>
                    </div>
                  </dl>

                  {src.website && (
                    <a
                      href={src.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 w-full py-1.5 px-3 rounded-lg border border-line bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:bg-subtle transition-colors"
                    >
                      <span>Open website</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="No data sources loaded"
          description="Source connection summaries will appear once the local API is running."
        />
      )}
    </div>
  );
};
