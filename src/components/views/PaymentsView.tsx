"use client";

import React from "react";
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  RefreshCw,
  RotateCcw,
  ServerCrash,
} from "lucide-react";
import { useWorkspaceStore } from "@/store/workspace-store";

export function PaymentsView() {
  const {
    runtimeState,
    setPaymentFilter,
    selectPayment,
    runIntent,
    isExecuting,
  } = useWorkspaceStore();

  const {
    records,
    statusFilter,
    selectedPaymentId,
    diagnosticsLoadedForId,
    diagnosticSource,
  } = runtimeState.payments;

  const visibleRecords = records.filter((r) =>
    statusFilter === "ALL" ? true : r.status === statusFilter
  );

  const selected =
    records.find((r) => r.id === (diagnosticsLoadedForId ?? selectedPaymentId)) ??
    null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">
            Payments & Gateway Failure Forensics
          </h2>
          <p className="text-xs text-zinc-400">
            Inspect gateway hops or express an intent like{" "}
            <span className="text-indigo-300">
              &ldquo;Find why payment PAY-9042 failed and retry it&rdquo;
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(["ALL", "FAILED", "RECOVERED", "SUCCEEDED", "REFUNDED"] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setPaymentFilter(st)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  statusFilter === st
                    ? "border-indigo-500 bg-indigo-500/15 text-indigo-200"
                    : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {st}
              </button>
            )
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Ledger Table */}
        <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70 lg:col-span-7">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-zinc-950/70 text-zinc-400">
                <tr>
                  <th scope="col" className="px-3.5 py-2.5 font-medium">
                    Payment / Invoice
                  </th>
                  <th scope="col" className="px-3.5 py-2.5 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-3.5 py-2.5 font-medium">
                    Amount
                  </th>
                  <th scope="col" className="px-3.5 py-2.5 font-medium">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70 tabular-nums">
                {visibleRecords.map((p) => {
                  const isActive = selected?.id === p.id;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => selectPayment(p.id)}
                      className={`cursor-pointer transition ${
                        isActive
                          ? "bg-indigo-500/10"
                          : "hover:bg-zinc-800/40"
                      }`}
                    >
                      <td className="px-3.5 py-2.5">
                        <div className="font-mono font-semibold text-zinc-100">
                          {p.id}
                        </div>
                        <div className="font-mono text-[10px] text-zinc-500">
                          {p.invoiceId}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="text-zinc-200">{p.customerName}</div>
                        <div className="text-[10px] text-zinc-500">
                          {p.paymentMethod}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-zinc-100">
                        ${p.amountUsd.toLocaleString()}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            p.status === "FAILED"
                              ? "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30"
                              : p.status === "RECOVERED"
                                ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                                : p.status === "REFUNDED"
                                  ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30"
                                  : "bg-zinc-800 text-zinc-300"
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Gateway Forensics Inspector */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 lg:col-span-5">
          {!selected ? (
            <div className="flex h-64 flex-col items-center justify-center text-center text-xs text-zinc-500">
              <ServerCrash className="mb-2 h-8 w-8 text-zinc-600" />
              <p>Select a payment or run a forensic intent to inspect gateway hops.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-zinc-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-zinc-100">
                      {selected.id}
                    </span>
                    {diagnosticSource && (
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                        Source: {diagnosticSource}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400">
                    {selected.customerName} · ${selected.amountUsd.toLocaleString()}
                  </p>
                </div>
                {selected.status === "FAILED" && selected.recoverable && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isExecuting}
                      onClick={() =>
                        void runIntent(`Retry payment ${selected.id}`)
                      }
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Retry</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExecuting}
                      onClick={() =>
                        void runIntent(`Issue credit memo refund for ${selected.id}`)
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Refund</span>
                    </button>
                  </div>
                )}
              </div>

              {selected.failureReason && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                    <AlertOctagon className="h-3.5 w-3.5" />
                    <span>
                      {selected.failureCode} · {selected.failureCategory}
                    </span>
                  </div>
                  <p className="mt-1 text-rose-200/90">{selected.failureReason}</p>
                </div>
              )}

              <div>
                <h4 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                  Gateway Execution Hops
                </h4>
                <ol className="space-y-2">
                  {selected.gatewayTrace.map((hop) => (
                    <li
                      key={`${hop.step}-${hop.service}`}
                      className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 font-medium text-zinc-200">
                          {hop.status === "OK" ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          ) : hop.status === "WARN" ? (
                            <Clock className="h-3.5 w-3.5 text-amber-400" />
                          ) : (
                            <AlertOctagon className="h-3.5 w-3.5 text-rose-400" />
                          )}
                          {hop.step}. {hop.service}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                          {hop.code} · {hop.latencyMs}ms
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-400">{hop.detail}</p>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5 text-[11px] text-zinc-400">
                <span className="font-semibold text-zinc-300">Webhook Archive: </span>
                {selected.webhookArchiveNotes}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
