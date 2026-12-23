"use client";

import React, { useRef } from "react";
import {
  Home,
  TrendingUp,
  Map,
  Sun,
  CheckCircle2,
  Cpu,
  History,
  Table2,
  Database,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";

export type PageId =
  | "overview"
  | "forecast"
  | "market-intelligence"
  | "weather-crop"
  | "model-lab"
  | "backtesting"
  | "data-explorer"
  | "data-sources"
  | "experiments"
  | "settings";

interface NavItem {
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  heading: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    heading: "Market",
    items: [
      { id: "overview", label: "Overview", icon: Home },
      { id: "forecast", label: "Forecast", icon: TrendingUp },
      { id: "market-intelligence", label: "Mandis & trends", icon: Map },
      { id: "weather-crop", label: "Crop calendar", icon: Sun },
    ],
  },
  {
    heading: "Analysis",
    items: [
      { id: "backtesting", label: "Past accuracy", icon: CheckCircle2 },
      { id: "model-lab", label: "Models", icon: Cpu },
      { id: "experiments", label: "Saved runs", icon: History },
    ],
  },
  {
    heading: "Workspace",
    items: [
      { id: "data-explorer", label: "Data tables", icon: Table2 },
      { id: "data-sources", label: "Data sources", icon: Database },
      { id: "settings", label: "Settings", icon: Settings },
    ],
  },
];

interface SidebarProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const NavList: React.FC<{
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  collapsed?: boolean;
}> = ({ activePage, onSelectPage, collapsed = false }) => (
  <div className="space-y-5">
    {NAV_GROUPS.map((group, gIdx) => (
      <div key={group.heading} className="space-y-1">
        {!collapsed ? (
          <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            {group.heading}
          </div>
        ) : (
          gIdx > 0 && <div className="mx-3 my-2 h-px bg-line" aria-hidden="true" />
        )}
        <ul className="space-y-0.5">
          {group.items.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onSelectPage(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  title={collapsed ? item.label : undefined}
                  className={`relative w-full flex items-center gap-2.5 rounded-lg text-[13px] transition-colors ${
                    collapsed ? "justify-center px-0 py-2" : "px-3 py-1.5"
                  } ${
                    isActive
                      ? "bg-brand-soft text-brand font-semibold"
                      : "text-ink-secondary font-medium hover:text-ink hover:bg-subtle"
                  }`}
                >
                  {isActive && !collapsed && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-brand"
                    />
                  )}
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? "text-brand" : "text-ink-muted"
                    }`}
                    aria-hidden="true"
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    ))}
  </div>
);

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onSelectPage,
  collapsed,
  onToggleCollapse,
}) => {
  const drawerRef = useRef<HTMLDivElement>(null);

  const handleMobileSelect = (page: PageId) => {
    onSelectPage(page);
    const el = drawerRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (el?.hidePopover) {
      try {
        el.hidePopover();
      } catch {
        // Ignore if already hidden
      }
    }
  };

  return (
    <>
      {/* Desktop persistent slim rail */}
      <aside
        aria-label="Primary navigation"
        className={`hidden lg:flex flex-col justify-between shrink-0 bg-surface border-r border-line transition-[width] duration-200 ${
          collapsed ? "w-14" : "w-56"
        }`}
      >
        <nav aria-label="Primary" className="p-2.5 pt-4 overflow-y-auto scroller">
          <NavList
            activePage={activePage}
            onSelectPage={onSelectPage}
            collapsed={collapsed}
          />
        </nav>

        <div className="p-2.5 border-t border-line flex items-center justify-between">
          {!collapsed && (
            <span className="px-1.5 text-[11px] text-ink-muted">Local desk</span>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-subtle transition-colors ${
              collapsed ? "mx-auto" : ""
            }`}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </aside>

      {/* Mobile navigation drawer using native Popover API */}
      <div
        ref={drawerRef}
        id="mobile-nav-drawer"
        {...({ popover: "auto" } as any)}
        aria-label="Navigation menu"
        className="mobile-nav-drawer lg:hidden"
      >
        <div className="h-14 px-4 border-b border-line flex items-center justify-between">
          <span className="font-serif text-[17px] font-semibold text-ink">
            JeeraQuant
          </span>
          <button
            type="button"
            {...({ popovertarget: "mobile-nav-drawer", popovertargetaction: "hide" } as any)}
            aria-label="Close navigation menu"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-subtle transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <nav aria-label="Mobile navigation" className="p-3">
          <NavList activePage={activePage} onSelectPage={handleMobileSelect} />
        </nav>
      </div>
    </>
  );
};
