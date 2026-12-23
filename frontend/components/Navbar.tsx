"use client";

import React from "react";
import { Menu, RefreshCw } from "lucide-react";
import { formatDate } from "@/lib/format";

interface NavbarProps {
  currentMarket: string;
  onSelectMarket: (market: string) => void;
  markets: any[];
  systemStatus: any;
  onRefresh: () => void;
  isRefreshing: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentMarket,
  onSelectMarket,
  markets,
  systemStatus,
  onRefresh,
  isRefreshing,
}) => {
  const freshness = systemStatus?.data_freshness;

  return (
    <header className="h-14 border-b border-line bg-surface px-4 md:px-5 flex items-center justify-between gap-4 sticky top-0 z-30">
      <div className="flex items-center gap-3 min-w-0">
        {/* Mobile navigation drawer trigger (native Popover API) */}
        <button
          type="button"
          {...({ popovertarget: "mobile-nav-drawer", popovertargetaction: "toggle" } as any)}
          aria-controls="mobile-nav-drawer"
          aria-label="Open navigation menu"
          className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-line text-ink-secondary hover:text-ink hover:bg-subtle transition-colors shrink-0"
        >
          <Menu className="w-4 h-4" aria-hidden="true" />
        </button>

        {/* Minimal wordmark */}
        <div className="flex items-center gap-2 shrink-0">
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
            className="text-brand shrink-0"
          >
            <rect width="20" height="20" rx="5" fill="currentColor" fillOpacity="0.14" />
            <path
              d="M5 13.2L8.3 9.8L11 11.8L15 6.8"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="15" cy="6.8" r="1.5" fill="currentColor" />
          </svg>
          <span className="font-serif text-[17px] font-semibold tracking-tight text-ink">
            JeeraQuant
          </span>
        </div>

        <span className="hidden sm:block h-4 w-px bg-line shrink-0" aria-hidden="true" />

        {/* Mandi picker */}
        <div className="flex items-center gap-2 min-w-0">
          <label
            htmlFor="mandi-selector"
            className="hidden sm:inline text-xs font-medium text-ink-muted whitespace-nowrap"
          >
            Mandi
          </label>
          <select
            id="mandi-selector"
            value={currentMarket}
            onChange={(e) => onSelectMarket(e.target.value)}
            className="bg-subtle border border-line hover:border-line-strong text-xs font-medium text-ink rounded-lg px-2.5 py-1.5 cursor-pointer transition-colors max-w-[165px] sm:max-w-none"
          >
            {markets.length > 0 ? (
              markets.map((m) => (
                <option key={m.market_id} value={m.market_id}>
                  {m.name}
                  {m.is_primary_benchmark ? " (Benchmark)" : ""}
                </option>
              ))
            ) : (
              <option value={currentMarket}>
                {currentMarket.charAt(0).toUpperCase() + currentMarket.slice(1)}
              </option>
            )}
          </select>
        </div>
      </div>

      {/* Right actions — quiet and unobtrusive */}
      <div className="flex items-center gap-3 shrink-0">
        {freshness && (
          <span className="hidden md:inline text-xs text-ink-muted tabular-nums whitespace-nowrap">
            Data through {formatDate(freshness)}
          </span>
        )}
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          aria-label="Refresh data"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:bg-subtle disabled:opacity-60 transition-colors"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-brand" : ""}`}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">{isRefreshing ? "Updating" : "Refresh"}</span>
        </button>
      </div>
    </header>
  );
};
