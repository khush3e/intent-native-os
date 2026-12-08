"use client";

import React, { useEffect } from "react";
import {
  ArrowRight,
  BarChart3,
  Boxes,
  Compass,
  CreditCard,
  FileCheck2,
  X,
} from "lucide-react";
import type { WorkspaceTab } from "@/kernel/types";
import { useWorkspaceStore } from "@/store/workspace-store";
import { CommandBar } from "./CommandBar";
import { GovernanceModal } from "./GovernanceModal";
import { KernelInspector } from "./inspector/KernelInspector";
import { AuditView } from "./views/AuditView";
import { CatalogView } from "./views/CatalogView";
import { PaymentsView } from "./views/PaymentsView";
import { ReportsView } from "./views/ReportsView";

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "catalog", label: "Catalog & Compare", icon: Boxes },
  { id: "payments", label: "Payments Forensics", icon: CreditCard },
  { id: "reports", label: "Executive Reports", icon: BarChart3 },
  { id: "audit", label: "Audit Ledger", icon: FileCheck2 },
];

const TOUR_ACTS = [
  {
    title: "Act 1/4 — Parallel Cross-Domain Fan-Out",
    detail:
      "Two independent DAG branches (Catalog Comparison + CSV Report) executed concurrently via SSE streaming.",
  },
  {
    title: "Act 2/4 — Shadow Dry-Run Blast Radius",
    detail:
      "Simulated PAY-9043 ($4,200 < $5,000 ABAC limit) in ephemeral memory. Inspect the JSON-Patch diff or click Commit Plan.",
  },
  {
    title: "Act 3/4 — Chaos Self-Healing Fallback",
    detail:
      "Simulated a primary gateway telemetry outage; the kernel automatically rerouted to the immutable Webhook Archive.",
  },
  {
    title: "Act 4/4 — Cryptographic Audit & Tamper Detection",
    detail:
      "Every action is SHA-256 hash-chained. Try clicking Tamper Test on any row to watch chain verification catch it.",
  },
];

export function WorkspaceShell() {
  const {
    hydrated,
    hydrate,
    runtimeState,
    setActiveTab,
    errorBanner,
    clearError,
    tourStep,
    nextTourStep,
    exitGuidedTour,
    isExecuting,
  } = useWorkspaceStore();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <CommandBar />
      <GovernanceModal />

      {tourStep !== null && TOUR_ACTS[tourStep] && (
        <div className="border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-100">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-emerald-400" />
              <span>
                <strong className="text-emerald-300">
                  {TOUR_ACTS[tourStep].title}:
                </strong>{" "}
                {TOUR_ACTS[tourStep].detail}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => void nextTourStep()}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <span>{tourStep < 3 ? "Next Act" : "Finish Tour"}</span>
                <ArrowRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={exitGuidedTour}
                className="rounded-md border border-emerald-500/30 px-2.5 py-1 text-xs text-emerald-200 hover:bg-emerald-500/20"
              >
                Exit
              </button>
            </div>
          </div>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="flex items-center justify-between border-b border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs text-rose-200"
        >
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={clearError}
            aria-label="Dismiss error"
            className="rounded p-0.5 hover:bg-rose-500/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col lg:flex-row">
        {/* Classic Left Navigation (proving shared real app state) */}
        <nav
          aria-label="Workspace Modules"
          className="flex gap-1 overflow-x-auto border-b border-zinc-800 bg-zinc-950 p-2 lg:w-52 lg:flex-col lg:border-r lg:border-b-0 lg:p-3"
        >
          <div className="hidden px-2.5 pb-2 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase lg:block">
            Live Modules
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = runtimeState.activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition ${
                  active
                    ? "bg-indigo-600/15 text-indigo-200 ring-1 ring-indigo-500/40"
                    : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Main Live Application Canvas */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          {!hydrated ? (
            <div className="flex h-64 items-center justify-center text-xs text-zinc-500">
              Booting WebIntentOS Kernel & hydrating SQLite state...
            </div>
          ) : runtimeState.activeTab === "catalog" ? (
            <CatalogView />
          ) : runtimeState.activeTab === "payments" ? (
            <PaymentsView />
          ) : runtimeState.activeTab === "reports" ? (
            <ReportsView />
          ) : (
            <AuditView />
          )}
        </main>

        {/* Split-Pane OS Kernel Inspector */}
        <KernelInspector />
      </div>
    </div>
  );
}
