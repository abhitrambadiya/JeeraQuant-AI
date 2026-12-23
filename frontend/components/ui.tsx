"use client";

import React from "react";
import { ArrowUpRight, ArrowDownRight, Minus, AlertCircle } from "lucide-react";

interface PageHeaderProps {
  title: string;
  description: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  actions,
}) => (
  <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-line">
    <div className="space-y-1 min-w-0">
      <h1 className="font-serif text-[28px] leading-tight font-semibold tracking-tight text-ink">
        {title}
      </h1>
      <p className="text-sm text-ink-secondary max-w-2xl leading-relaxed">
        {description}
      </p>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </header>
);

interface SectionHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  description,
  actions,
}) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
    <div className="space-y-0.5 min-w-0">
      <h2 className="text-base font-semibold text-ink tracking-tight">{title}</h2>
      {description && <p className="text-xs text-ink-muted leading-relaxed">{description}</p>}
    </div>
    {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

interface DirectionBadgeProps {
  direction?: string;
  label?: string;
}

export const DirectionBadge: React.FC<DirectionBadgeProps> = ({
  direction,
  label,
}) => {
  const norm = (direction || "STABLE").toUpperCase();
  if (norm === "INCREASE") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium bg-positive-soft text-positive border border-positive-line whitespace-nowrap">
        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label || "Up"}</span>
      </span>
    );
  }
  if (norm === "DECREASE") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium bg-negative-soft text-negative border border-negative-line whitespace-nowrap">
        <ArrowDownRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label || "Down"}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium bg-subtle text-ink-secondary border border-line whitespace-nowrap">
      <Minus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label || "Steady"}</span>
    </span>
  );
};

interface StatusPillProps {
  tone?: "positive" | "warning" | "negative" | "neutral" | "brand";
  children: React.ReactNode;
}

export const StatusPill: React.FC<StatusPillProps> = ({
  tone = "neutral",
  children,
}) => {
  const styles: Record<string, string> = {
    positive: "bg-positive-soft text-positive border-positive-line",
    warning: "bg-warning-soft text-warning border-warning-line",
    negative: "bg-negative-soft text-negative border-negative-line",
    brand: "bg-brand-soft text-brand border-brand-line",
    neutral: "bg-subtle text-ink-secondary border-line",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium border whitespace-nowrap ${styles[tone]}`}
    >
      {children}
    </span>
  );
};

interface TableRegionProps {
  label: string;
  children: React.ReactNode;
  className?: string;
}

export const TableRegion: React.FC<TableRegionProps> = ({
  label,
  children,
  className = "",
}) => (
  <div
    tabIndex={0}
    role="region"
    aria-label={label}
    className={`table-region rounded-lg border border-line bg-surface ${className}`}
  >
    {children}
  </div>
);

interface RangeSliderProps {
  id: string;
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  displayValue: string;
  onChange: (value: number) => void;
  fillColor?: string;
}

export const RangeSlider: React.FC<RangeSliderProps> = ({
  id,
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  displayValue,
  onChange,
  fillColor,
}) => {
  const style = {
    "--attr-min": String(min),
    "--attr-max": String(max),
    "--control-value": String(value),
    ...(fillColor ? { "--slider-fill-color": fillColor } : {}),
  } as React.CSSProperties;

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
        <span className="text-sm font-semibold tabular-nums text-ink">
          {displayValue}
        </span>
      </div>
      {hint && <p className="text-xs text-ink-muted">{hint}</p>}
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={displayValue}
        onChange={(e) => onChange(Number(e.target.value))}
        className="jeera-slider"
        style={style}
      />
      <div className="flex justify-between text-[11px] text-ink-muted tabular-nums -mt-1">
        <span>{min > 0 ? `+${min}` : min}</span>
        <span>0</span>
        <span>{max > 0 ? `+${max}` : max}</span>
      </div>
    </div>
  );
};

interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  action,
}) => (
  <div className="rounded-xl border border-line bg-surface p-8 text-center space-y-2">
    <div className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-subtle text-ink-muted mx-auto">
      <AlertCircle className="w-4 h-4" aria-hidden="true" />
    </div>
    <h3 className="text-sm font-semibold text-ink">{title}</h3>
    <p className="text-xs text-ink-secondary max-w-md mx-auto leading-relaxed">
      {description}
    </p>
    {action && <div className="pt-2">{action}</div>}
  </div>
);

interface ConfirmBarProps {
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}

export const ConfirmBar: React.FC<ConfirmBarProps> = ({
  message,
  confirmLabel,
  onConfirm,
  onCancel,
  busy = false,
}) => (
  <div
    role="alertdialog"
    aria-label="Confirm action"
    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-warning-line bg-warning-soft px-4 py-3 text-sm"
  >
    <p className="text-ink font-medium">{message}</p>
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={onCancel}
        disabled={busy}
        className="px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-ink hover:bg-hover transition-colors"
      >
        Cancel
      </button>
      <button
        type="button"
        onClick={onConfirm}
        disabled={busy}
        className="px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-xs font-medium hover:bg-brand-hover transition-colors disabled:opacity-60"
      >
        {busy ? "Working…" : confirmLabel}
      </button>
    </div>
  </div>
);
