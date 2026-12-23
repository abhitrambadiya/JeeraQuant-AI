"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Search, Download, ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader, TableRegion, EmptyState } from "@/components/ui";
import { formatDate, formatDatasetLabel } from "@/lib/format";
import { api } from "@/lib/api";

interface DataExplorerPageProps {
  datasets: any[];
}

export const DataExplorerPage: React.FC<DataExplorerPageProps> = ({ datasets }) => {
  const [selectedDataset, setSelectedDataset] = useState<string>("mandi_prices");
  const [recordsData, setRecordsData] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeSearch, setActiveSearch] = useState<string>("");
  const [offset, setOffset] = useState<number>(0);
  const limit = 50;
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const fetchRecords = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getRecords(selectedDataset, limit, offset, activeSearch);
      setRecordsData(res);
    } catch (e) {
      console.error("Failed to load records:", e);
    } finally {
      setIsLoading(false);
    }
  }, [selectedDataset, offset, activeSearch]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setOffset(0);
    setActiveSearch(searchQuery.trim());
  };

  const currentMeta = datasets.find((d) => d.dataset_name === selectedDataset);
  const totalRows = Number(recordsData?.total_rows || 0);

  const handleExportCSV = () => {
    if (!recordsData?.rows?.length) return;
    const cols: string[] = recordsData.columns;
    const header = cols.join(",") + "\n";
    const body = recordsData.rows
      .map((r: any) => cols.map((c) => `"${r[c] ?? ""}"`).join(","))
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedDataset}_export.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data tables"
        description="Browse, filter, and export the local records used to compute charts and forecasts."
        actions={
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={!recordsData?.rows?.length}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:bg-subtle disabled:opacity-50 transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export page CSV
          </button>
        }
      />

      {/* Dataset tabs + search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Choose dataset"
          className="flex flex-wrap items-center gap-1.5"
        >
          {(datasets.length
            ? datasets
            : [{ dataset_name: "mandi_prices" }]
          ).map((d) => {
            const active = d.dataset_name === selectedDataset;
            return (
              <button
                key={d.dataset_name}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedDataset(d.dataset_name);
                  setOffset(0);
                  setSearchQuery("");
                  setActiveSearch("");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  active
                    ? "bg-brand-soft border-brand-line text-brand"
                    : "bg-surface border-line text-ink-secondary hover:text-ink hover:bg-subtle"
                }`}
              >
                {formatDatasetLabel(d.dataset_name)}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2 w-full md:w-72">
          <div className="relative flex-1">
            <label htmlFor="table-search" className="sr-only">
              Search rows
            </label>
            <Search
              className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="table-search"
              type="search"
              placeholder="Filter rows…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface pl-8 pr-3 py-1.5 text-xs text-ink placeholder:text-ink-muted"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-ink hover:bg-subtle"
          >
            Go
          </button>
        </form>
      </div>

      {/* Compact metadata summary line */}
      {currentMeta && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
          <span className="tabular-nums">
            <strong className="font-semibold text-ink">
              {Number(currentMeta.row_count).toLocaleString("en-IN")}
            </strong>{" "}
            rows
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {formatDate(currentMeta.earliest_date)} – {formatDate(currentMeta.latest_date)}
          </span>
          <span aria-hidden="true">·</span>
          <span>Source: {currentMeta.source}</span>
          <span aria-hidden="true">·</span>
          <span>{currentMeta.storage_format}</span>
        </div>
      )}

      {/* Data Table */}
      {recordsData?.columns?.length ? (
        <div className="space-y-3">
          <TableRegion
            label={`${formatDatasetLabel(selectedDataset)} records`}
            className="max-h-[520px] overflow-y-auto"
          >
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-subtle text-ink-secondary font-medium border-b border-line">
                <tr>
                  {recordsData.columns.map((col: string) => (
                    <th key={col} scope="col" className="py-2.5 px-3 whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={recordsData.columns.length}
                      className="py-10 text-center text-ink-muted"
                    >
                      Loading rows…
                    </td>
                  </tr>
                ) : recordsData.rows?.length ? (
                  recordsData.rows.map((row: any, i: number) => (
                    <tr key={i} className="hover:bg-subtle/60">
                      {recordsData.columns.map((col: string) => (
                        <td
                          key={col}
                          className="py-2 px-3 text-ink-secondary tabular-nums whitespace-nowrap max-w-[220px] truncate"
                        >
                          {row[col] !== null && row[col] !== undefined ? String(row[col]) : "—"}
                        </td>
                      ))}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={recordsData.columns.length}
                      className="py-10 text-center text-ink-muted"
                    >
                      No matching rows found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </TableRegion>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span className="tabular-nums">
              {totalRows > 0
                ? `Showing ${offset + 1}–${Math.min(offset + limit, totalRows)} of ${totalRows.toLocaleString("en-IN")}`
                : "0 rows"}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous page"
                onClick={() => setOffset((p) => Math.max(0, p - limit))}
                disabled={offset === 0}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-line bg-surface text-ink-secondary hover:text-ink hover:bg-subtle disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next page"
                onClick={() => setOffset((p) => p + limit)}
                disabled={offset + limit >= totalRows}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-line bg-surface text-ink-secondary hover:text-ink hover:bg-subtle disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <EmptyState
          title="No dataset loaded"
          description="Select a table once the local API is running to inspect stored records."
        />
      )}
    </div>
  );
};
