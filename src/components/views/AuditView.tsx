"use client";

import React, { useState } from "react";
import {
  Download,
  History,
  Lock,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import { useWorkspaceStore } from "@/store/workspace-store";

export function AuditView() {
  const {
    auditLogs,
    chainVerification,
    replayAuditEntry,
    toggleTamperAudit,
  } = useWorkspaceStore();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedEntry =
    auditLogs.find((e) => e.id === selectedId) ?? auditLogs[0] ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">
            Cryptographic Audit Ledger
          </h2>
          <p className="text-xs text-zinc-400">
            Immutable SHA-256 hash-chained log of every intent, RBAC decision, state
            diff, and verification assertion.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
              chainVerification.valid
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/40 bg-rose-500/10 text-rose-300"
            }`}
          >
            {chainVerification.valid ? (
              <ShieldCheck className="h-4 w-4" />
            ) : (
              <ShieldX className="h-4 w-4" />
            )}
            <span>
              Hash Chain:{" "}
              {chainVerification.valid
                ? `VERIFIED (${chainVerification.totalEntries} entries)`
                : `TAMPER DETECTED AT ${chainVerification.brokenAtId}`}
            </span>
          </div>

          <a
            href="/api/audit?format=json"
            download="webintentos-audit-ledger.json"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </a>
        </div>
      </div>

      {auditLogs.length === 0 ? (
        <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 text-xs text-zinc-500">
          <Lock className="mb-2 h-7 w-7 text-zinc-600" />
          <p>Execute an intent to record the first hash-chained audit entry.</p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70 lg:col-span-7">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-950/70 text-zinc-400">
                  <tr>
                    <th scope="col" className="px-3 py-2.5 font-medium">
                      Audit ID / Trace
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-medium">
                      Actor & Role
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-medium">
                      Intent
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-medium">
                      Outcome
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {auditLogs.map((entry) => {
                    const active = selectedEntry?.id === entry.id;
                    return (
                      <tr
                        key={entry.id}
                        onClick={() => setSelectedId(entry.id)}
                        className={`cursor-pointer transition ${
                          active ? "bg-indigo-500/10" : "hover:bg-zinc-800/40"
                        }`}
                      >
                        <td className="px-3 py-2.5 font-mono">
                          <div className="font-semibold text-zinc-100">
                            {entry.id}
                          </div>
                          <div className="text-[10px] text-zinc-500">
                            {entry.entryHash.slice(0, 12)}...
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="text-zinc-200">{entry.actorName}</div>
                          <div className="text-[10px] text-zinc-400">
                            {entry.role}
                          </div>
                        </td>
                        <td className="max-w-[220px] truncate px-3 py-2.5 text-zinc-300">
                          {entry.rawIntent}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              entry.status === "COMPLETED"
                                ? "bg-emerald-500/15 text-emerald-300"
                                : entry.status === "BLOCKED_PERMISSION"
                                  ? "bg-rose-500/15 text-rose-300"
                                  : "bg-amber-500/15 text-amber-300"
                            }`}
                          >
                            {entry.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {selectedEntry && (
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 text-xs lg:col-span-5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-zinc-800 pb-2.5">
                <div>
                  <div className="font-mono text-sm font-semibold text-zinc-100">
                    {selectedEntry.id} · {selectedEntry.traceId}
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-400">
                    {new Date(selectedEntry.timestamp).toLocaleString()} ·{" "}
                    {selectedEntry.durationMs}ms · {selectedEntry.clicksSaved} clicks saved
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => replayAuditEntry(selectedEntry)}
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                  >
                    <History className="h-3 w-3" />
                    <span>Replay Trace</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleTamperAudit(selectedEntry.id)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                      selectedEntry.rawIntent.endsWith(" [TAMPERED]")
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                        : "border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                    }`}
                  >
                    <ShieldAlert className="h-3 w-3" />
                    <span>
                      {selectedEntry.rawIntent.endsWith(" [TAMPERED]")
                        ? "Restore Row"
                        : "Tamper Test"}
                    </span>
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-zinc-400 uppercase">
                  Policy Evaluation
                </div>
                <p className="mt-1 rounded bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300">
                  {selectedEntry.policySummary}
                </p>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-zinc-400 uppercase">
                  SHA-256 Chain Link
                </div>
                <div className="mt-1 space-y-1 rounded bg-zinc-950 p-2 font-mono text-[10px] text-zinc-400">
                  <div className="truncate">prev: {selectedEntry.prevHash}</div>
                  <div className="truncate text-emerald-300">
                    hash: {selectedEntry.entryHash}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-zinc-400 uppercase">
                  RFC 6902 State Diff
                </div>
                <pre className="mt-1 max-h-48 overflow-auto rounded bg-zinc-950 p-2 font-mono text-[10px] text-indigo-200">
                  {JSON.stringify(
                    JSON.parse(selectedEntry.stateDiffJson),
                    null,
                    2
                  )}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
