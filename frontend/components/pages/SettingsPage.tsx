"use client";

import React, { useSyncExternalStore } from "react";
import { Monitor, Sun, Moon } from "lucide-react";
import { PageHeader, SectionHeader } from "@/components/ui";

interface SettingsPageProps {
  health: any;
}

type ThemePreference = "system" | "light" | "dark";

const themeListeners = new Set<() => void>();

function subscribeTheme(callback: () => void) {
  themeListeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (e.key === "color-scheme") {
      const next: ThemePreference =
        e.newValue === "light" || e.newValue === "dark" ? e.newValue : "system";
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.setAttribute("content", next === "system" ? "light dark" : next);
      callback();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    themeListeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function getThemeSnapshot(): ThemePreference {
  try {
    const stored = localStorage.getItem("color-scheme");
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // Storage may be unavailable
  }
  return "system";
}

function getThemeServerSnapshot(): ThemePreference {
  return "system";
}

function subscribeSystemScheme(callback: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getSystemSchemeSnapshot(): "light" | "dark" {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function getSystemSchemeServerSnapshot(): "light" | "dark" {
  return "light";
}

function applyColorScheme(pref: ThemePreference) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", pref === "system" ? "light dark" : pref);
  }
  try {
    if (pref === "system") {
      localStorage.removeItem("color-scheme");
    } else {
      localStorage.setItem("color-scheme", pref);
    }
  } catch {
    // Storage may be unavailable
  }
  themeListeners.forEach((cb) => cb());
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ health }) => {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getThemeServerSnapshot
  );
  const systemPref = useSyncExternalStore(
    subscribeSystemScheme,
    getSystemSchemeSnapshot,
    getSystemSchemeServerSnapshot
  );

  const selectTheme = (next: ThemePreference) => {
    applyColorScheme(next);
  };

  const hardware = health?.hardware || {};

  const themeOptions: {
    value: ThemePreference;
    label: string;
    detail: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      value: "system",
      label: "System",
      detail: `Matches device (currently ${systemPref})`,
      icon: Monitor,
    },
    {
      value: "light",
      label: "Light",
      detail: "Warm paper background",
      icon: Sun,
    },
    {
      value: "dark",
      label: "Dark",
      detail: "Low-glare graphite surface",
      icon: Moon,
    },
  ];

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        title="Settings"
        description="Appearance preferences, local database locations, and machine diagnostics."
      />

      {/* Appearance (3-state system/light/dark override) */}
      <section className="rounded-xl border border-line bg-surface p-5 md:p-6 space-y-4">
        <SectionHeader
          title="Appearance"
          description="Follows your device theme by default, or pin light or dark mode."
        />

        <fieldset>
          <legend className="sr-only">Choose color theme</legend>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {themeOptions.map((opt) => {
              const Icon = opt.icon;
              const checked = theme === opt.value;
              return (
                <label
                  key={opt.value}
                  className={`flex flex-col gap-1.5 rounded-lg border-2 p-3.5 cursor-pointer transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand has-[:focus-visible]:outline-offset-2 ${
                    checked
                      ? "bg-brand-soft border-brand"
                      : "bg-surface border-line hover:bg-subtle/60"
                  }`}
                >
                  <input
                    type="radio"
                    name="color-scheme-pref"
                    value={opt.value}
                    checked={checked}
                    onChange={() => selectTheme(opt.value)}
                    className="sr-only"
                  />
                  <div className="flex items-center justify-between">
                    <Icon
                      className={`w-4 h-4 ${checked ? "text-brand" : "text-ink-muted"}`}
                      aria-hidden="true"
                    />
                    <span
                      className={`w-2 h-2 rounded-full ${
                        checked ? "bg-brand" : "bg-line-strong"
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="text-sm font-semibold text-ink">{opt.label}</div>
                  <div className="text-xs text-ink-muted">{opt.detail}</div>
                </label>
              );
            })}
          </div>
        </fieldset>
      </section>

      {/* Local machine diagnostics */}
      <section className="rounded-xl border border-line bg-surface p-5 md:p-6 space-y-4">
        <SectionHeader
          title="Local engine"
          description="All data processing and model training run directly on this computer."
        />
        <dl className="divide-y divide-line text-sm">
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-ink-muted">Platform</dt>
            <dd className="text-ink font-medium">{hardware.platform || "—"}</dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-ink-muted">CPU cores</dt>
            <dd className="text-ink font-medium tabular-nums">
              {hardware.cpu_cores ? `${hardware.cpu_cores} logical cores` : "—"}
            </dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-ink-muted">ML acceleration</dt>
            <dd className="text-ink font-medium">{hardware.acceleration || "—"}</dd>
          </div>
        </dl>
      </section>

      {/* Storage paths & env note */}
      <section className="rounded-xl border border-line bg-surface p-5 md:p-6 space-y-4">
        <SectionHeader
          title="Storage & API keys"
          description="Paths used by the local backend and optional feed configuration."
        />
        <dl className="divide-y divide-line text-sm">
          <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <dt className="text-ink-muted">DuckDB database</dt>
            <dd className="font-mono text-xs text-ink">database/jeeraquant.duckdb</dd>
          </div>
          <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <dt className="text-ink-muted">Parquet exports</dt>
            <dd className="font-mono text-xs text-ink">data/gold · data/silver</dd>
          </div>
          <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <dt className="text-ink-muted">Optional Data.gov.in key</dt>
            <dd className="text-xs text-ink-secondary">
              Set <code className="font-mono text-ink">DATAGOV_API_KEY</code> in{" "}
              <code className="font-mono text-ink">.env</code>
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
};
