"use client";

import React from "react";
import { BarChart3, Download, FileSpreadsheet, TrendingUp } from "lucide-react";
import { useWorkspaceStore } from "@/store/workspace-store";

export function ReportsView() {
  const { runtimeState, runIntent, isExecuting } = useWorkspaceStore();
  const { activeReport, exportedPayload, lastExportedFormat, lastExportedAt } =
    runtimeState.reports;

  const handleDownload = () => {
    if (!exportedPayload || !lastExportedFormat) return;
    const blob = new Blob([exportedPayload], {
      type: lastExportedFormat === "json" ? "application/json" : "text/csv",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `webintentos-report.${lastExportedFormat}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">
            Executive Revenue & Payment Reliability Reports
          </h2>
          <p className="text-xs text-zinc-400">
            Synthesize period metrics and export compliance-ready artifacts via intent:{" "}
            <span className="text-indigo-300">
              &ldquo;Prepare this report using last month&apos;s data and export csv&rdquo;
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isExecuting}
            onClick={() =>
              void runIntent("Prepare this report using last month's data and export csv")
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Generate Last Month Report</span>
          </button>
          {exportedPayload && (
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download .{lastExportedFormat}</span>
            </button>
          )}
        </div>
      </div>

      {!activeReport ? (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 text-center text-xs text-zinc-500">
          <FileSpreadsheet className="mb-2 h-8 w-8 text-zinc-600" />
          <p>No report generated in this session yet.</p>
          <p className="mt-1 text-zinc-600">
            Run an intent or click &ldquo;Generate Last Month Report&rdquo;.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Header Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 px-4 py-3">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-zinc-100">
                  {activeReport.title}
                </h3>
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                  {activeReport.id}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                {activeReport.periodLabel} ({activeReport.periodStart} →{" "}
                {activeReport.periodEnd})
              </p>
            </div>
            {lastExportedAt && (
              <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-300">
                Exported {lastExportedFormat?.toUpperCase()} ready
              </span>
            )}
          </div>

          {/* KPI Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
              <div className="text-xs text-zinc-400">Settled Revenue</div>
              <div className="mt-1 text-2xl font-bold text-emerald-300">
                ${activeReport.totalRevenueUsd.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">
                Across {activeReport.totalTransactions} transactions
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
              <div className="text-xs text-zinc-400">Failed Volume</div>
              <div className="mt-1 text-2xl font-bold text-rose-300">
                ${activeReport.failedVolumeUsd.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">
                {activeReport.failedTransactions} failed invoices
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
              <div className="text-xs text-zinc-400">Recovered Volume</div>
              <div className="mt-1 text-2xl font-bold text-indigo-300">
                ${activeReport.recoveredVolumeUsd.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">
                Via automated/operator retry
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
              <div className="text-xs text-zinc-400">Failure Rate</div>
              <div className="mt-1 text-2xl font-bold text-amber-300">
                {activeReport.failureRatePercent}%
              </div>
              <div className="mt-1 text-[11px] text-zinc-500">
                Generated by {activeReport.createdByRole}
              </div>
            </div>
          </div>

          {/* Root Cause Breakdown + Export Preview */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
              <h4 className="mb-3 text-xs font-semibold tracking-wider text-zinc-400 uppercase">
                Failure Root-Cause Breakdown
              </h4>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 text-zinc-500">
                  <tr>
                    <th scope="col" className="pb-2 font-medium">
                      Category
                    </th>
                    <th scope="col" className="pb-2 font-medium">
                      Count
                    </th>
                    <th scope="col" className="pb-2 text-right font-medium">
                      Volume
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70 tabular-nums">
                  {activeReport.topFailureReasons.map((r) => (
                    <tr key={r.reason}>
                      <td className="py-2 text-zinc-200">{r.reason}</td>
                      <td className="py-2 text-zinc-400">{r.count}</td>
                      <td className="py-2 text-right font-medium text-rose-300">
                        ${r.volumeUsd.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {exportedPayload && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                <h4 className="mb-2 text-xs font-semibold tracking-wider text-zinc-400 uppercase">
                  Exported Artifact Preview ({lastExportedFormat?.toUpperCase()})
                </h4>
                <pre className="max-h-48 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300">
                  {exportedPayload}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
