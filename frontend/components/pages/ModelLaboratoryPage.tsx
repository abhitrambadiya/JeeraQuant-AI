"use client";

import React, { useState, useEffect } from "react";
import { Play, RefreshCw } from "lucide-react";
import {
  PageHeader,
  SectionHeader,
  StatusPill,
  TableRegion,
  RangeSlider,
  ConfirmBar,
  EmptyState,
} from "@/components/ui";
import { formatDate } from "@/lib/format";
import { api } from "@/lib/api";

interface ModelLaboratoryPageProps {
  models: any[];
  backtest: any;
  marketId: string;
  onRefreshModels: () => void;
}

const ALGO_OPTIONS = [
  { id: "lightgbm", label: "LightGBM", note: "Fast gradient boosted trees" },
  { id: "catboost", label: "CatBoost", note: "Strong on seasonal patterns" },
  { id: "sarimax", label: "SARIMAX", note: "Classical time-series baseline" },
  { id: "tft", label: "Transformer", note: "Neural quantile forecaster" },
];

function formatResBand(hMetrics?: any): string {
  if (!hMetrics || hMetrics.p10_res === undefined || hMetrics.p90_res === undefined) {
    return "—";
  }
  const low = (Math.abs(Number(hMetrics.p10_res)) * 100).toFixed(2);
  const high = (Math.abs(Number(hMetrics.p90_res)) * 100).toFixed(2);
  return `-${low}% / +${high}%`;
}

export const ModelLaboratoryPage: React.FC<ModelLaboratoryPageProps> = ({
  models,
  backtest,
  marketId,
  onRefreshModels,
}) => {
  const [selectedAlgos, setSelectedAlgos] = useState<string[]>([
    "lightgbm",
    "catboost",
    "sarimax",
    "tft",
  ]);
  const [tuneOptuna, setTuneOptuna] = useState<boolean>(false);
  const [optunaTrials, setOptunaTrials] = useState<number>(10);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<any>(null);
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [pendingPromote, setPendingPromote] = useState<string | null>(null);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "positive" | "negative"; text: string } | null>(null);

  useEffect(() => {
    if (!activeJobId) return;
    const interval = setInterval(async () => {
      try {
        const status = await api.getTrainingStatus(activeJobId);
        setJobStatus(status);
        if (status.status === "COMPLETED" || status.status === "FAILED") {
          setActiveJobId(null);
          onRefreshModels();
        }
      } catch (e) {
        console.error("Polling error:", e);
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [activeJobId, onRefreshModels]);

  const toggleAlgo = (algo: string) => {
    setSelectedAlgos((prev) =>
      prev.includes(algo) ? prev.filter((a) => a !== algo) : [...prev, algo]
    );
  };

  const handleStartTraining = async () => {
    setIsStarting(true);
    setFeedback(null);
    try {
      const res = await api.startTraining({
        target_market: marketId,
        algorithms: selectedAlgos,
        tune_optuna: tuneOptuna,
        optuna_trials: optunaTrials,
      });
      setActiveJobId(res.job_id);
      setJobStatus({
        status: "RUNNING",
        progress_pct: 10,
        stage: "Preparing features and models…",
        logs: ["Training job started on this machine."],
      });
    } catch {
      setFeedback({
        tone: "negative",
        text: "Could not start training. Make sure the local API is running.",
      });
    } finally {
      setIsStarting(false);
    }
  };

  const handleConfirmPromote = async () => {
    if (!pendingPromote) return;
    setPromotingId(pendingPromote);
    setFeedback(null);
    try {
      await api.promoteModel(pendingPromote);
      setFeedback({
        tone: "positive",
        text: `Promoted ${pendingPromote} to active.`,
      });
      setPendingPromote(null);
      onRefreshModels();
    } catch {
      setFeedback({
        tone: "negative",
        text: `Could not promote ${pendingPromote}.`,
      });
    } finally {
      setPromotingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Models"
        description="Retrain forecasting models on your local computer and manage which versions are active."
      />

      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            feedback.tone === "positive"
              ? "bg-positive-soft border-positive-line text-positive"
              : "bg-negative-soft border-negative-line text-negative"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Retraining panel */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <section className="lg:col-span-2 rounded-xl border border-line bg-surface p-5 space-y-5">
          <SectionHeader
            title="Train models"
            description={`Target mandi: ${marketId.charAt(0).toUpperCase() + marketId.slice(1)}`}
          />

          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-ink-secondary mb-1.5">
              Choose models to include
            </legend>
            <div className="space-y-2">
              {ALGO_OPTIONS.map((a) => {
                const checked = selectedAlgos.includes(a.id);
                return (
                  <label
                    key={a.id}
                    className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 cursor-pointer transition-colors ${
                      checked
                        ? "bg-brand-soft border-brand-line"
                        : "bg-surface border-line hover:bg-subtle/60"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAlgo(a.id)}
                      className="mt-0.5 w-4 h-4 accent-brand rounded cursor-pointer"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-ink">
                        {a.label}
                      </span>
                      <span className="block text-xs text-ink-muted">{a.note}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="rounded-lg border border-line bg-subtle/60 p-3.5 space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-xs font-medium text-ink">
                Auto-tune settings (Optuna)
              </span>
              <input
                type="checkbox"
                checked={tuneOptuna}
                onChange={(e) => setTuneOptuna(e.target.checked)}
                className="w-4 h-4 accent-brand rounded cursor-pointer"
              />
            </label>
            {tuneOptuna && (
              <RangeSlider
                id="optuna-trials"
                label="Search trials"
                min={5}
                max={50}
                step={5}
                value={optunaTrials}
                displayValue={`${optunaTrials}`}
                onChange={setOptunaTrials}
              />
            )}
          </div>

          <button
            type="button"
            onClick={handleStartTraining}
            disabled={isStarting || Boolean(activeJobId) || selectedAlgos.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-brand hover:bg-brand-hover text-brand-ink text-sm font-medium disabled:opacity-55 transition-colors"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{activeJobId ? "Training in progress…" : "Start training run"}</span>
          </button>
        </section>

        {/* Execution log */}
        <section className="lg:col-span-3 rounded-xl border border-line bg-surface p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink tracking-tight">Run output</h2>
              <p className="text-xs text-ink-muted">
                All training happens locally on your CPU / Apple Silicon.
              </p>
            </div>
            <StatusPill
              tone={
                jobStatus?.status === "RUNNING"
                  ? "warning"
                  : jobStatus?.status === "COMPLETED"
                  ? "positive"
                  : jobStatus?.status === "FAILED"
                  ? "negative"
                  : "neutral"
              }
            >
              {jobStatus?.status ? jobStatus.status.charAt(0) + jobStatus.status.slice(1).toLowerCase() : "Idle"}
            </StatusPill>
          </div>

          {jobStatus && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-ink font-medium">{jobStatus.stage}</span>
                <span className="text-ink-secondary tabular-nums">
                  {jobStatus.progress_pct}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-subtle overflow-hidden">
                <div
                  className="h-full rounded-full bg-brand transition-all duration-300"
                  style={{ width: `${jobStatus.progress_pct}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex-1 min-h-[200px] max-h-[300px] overflow-y-auto scroller rounded-lg border border-line bg-subtle/60 p-3.5 font-mono text-xs text-ink-secondary space-y-1">
            {jobStatus?.logs?.length ? (
              jobStatus.logs.map((line: string, i: number) => (
                <div key={i} className="leading-relaxed">
                  {line}
                </div>
              ))
            ) : (
              <p className="font-sans text-xs text-ink-muted leading-relaxed">
                No training job running. Select the models you want to retrain and click{" "}
                <strong className="font-medium text-ink">Start training run</strong> to rebuild forecasts and refresh accuracy metrics.
              </p>
            )}
          </div>

          {backtest && (
            <p className="text-xs text-ink-muted">
              Current combined ensemble averages{" "}
              <span className="font-medium text-ink tabular-nums">
                {backtest.overall_mape}%
              </span>{" "}
              typical error ({backtest.directional_accuracy}% directional accuracy) across historical tests.
            </p>
          )}
        </section>
      </div>

      {/* Registry table */}
      <section className="space-y-3">
        <SectionHeader
          title="Registered models"
          description="Residual bands show the 10th–90th percentile error observed during training."
          actions={
            <button
              type="button"
              onClick={onRefreshModels}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:bg-subtle"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Refresh
            </button>
          }
        />

        {pendingPromote && (
          <ConfirmBar
            message={`Promote "${pendingPromote}" to active for forecasts?`}
            confirmLabel="Promote"
            busy={Boolean(promotingId)}
            onConfirm={handleConfirmPromote}
            onCancel={() => setPendingPromote(null)}
          />
        )}

        {models.length ? (
          <TableRegion label="Registered forecasting models">
            <table className="w-full text-left text-sm border-collapse min-w-[680px]">
              <thead className="bg-subtle text-xs font-medium text-ink-secondary border-b border-line">
                <tr>
                  <th scope="col" className="py-2.5 px-4">Model</th>
                  <th scope="col" className="py-2.5 px-4">Status</th>
                  <th scope="col" className="py-2.5 px-4 text-right">1-day band</th>
                  <th scope="col" className="py-2.5 px-4 text-right">90-day band</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Trained</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {models.map((m) => {
                  const isActive = m.status === "ACTIVE";
                  const vm = m.validation_metrics || {};
                  return (
                    <tr key={m.model_id} className="hover:bg-subtle/60">
                      <th scope="row" className="py-3 px-4 font-normal">
                        <div className="font-medium text-ink">{m.algorithm}</div>
                        <div className="text-[11px] font-mono text-ink-muted">
                          {m.model_id}
                        </div>
                      </th>
                      <td className="py-3 px-4">
                        <StatusPill tone={isActive ? "positive" : "neutral"}>
                          {isActive ? "Active" : m.status}
                        </StatusPill>
                      </td>
                      <td className="py-3 px-4 text-right text-ink-secondary tabular-nums">
                        {formatResBand(vm.horizon_1)}
                      </td>
                      <td className="py-3 px-4 text-right text-ink-secondary tabular-nums">
                        {formatResBand(vm.horizon_90)}
                      </td>
                      <td className="py-3 px-4 text-right text-ink-muted tabular-nums">
                        {formatDate(m.trained_at)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isActive ? (
                          <span className="text-xs text-ink-muted">In use</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingPromote(m.model_id)}
                            className="px-2.5 py-1 rounded-lg border border-line bg-surface text-xs font-medium text-ink hover:bg-subtle"
                          >
                            Set active
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableRegion>
        ) : (
          <EmptyState
            title="No registered models found"
            description="Run a training job above to register model artifacts in the local database."
          />
        )}
      </section>
    </div>
  );
};
