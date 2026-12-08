"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Compass,
  FlaskConical,
  HelpCircle,
  Play,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";
import { ROLE_DEFINITIONS } from "@/kernel/rbac";
import type { ChaosFaultType, RoleId } from "@/kernel/types";
import { useWorkspaceStore } from "@/store/workspace-store";
import { ArchitectureModal } from "./ArchitectureModal";

const DEMO_INTENTS = [
  {
    label: "Compare 3 Cloud SKUs <$500",
    prompt: "Compare top 3 cloud storage plans under $500 by SLA",
  },
  {
    label: "Parallel: Compare SKUs + CSV Report",
    prompt: "Compare top 3 cloud storage plans under $500 and prepare last month's CSV report",
  },
  {
    label: "Cross-Domain: Recover PAY-9042 + CSV Report",
    prompt: "Diagnose PAY-9042, retry it, and regenerate last month's report as CSV",
  },
  {
    label: "ABAC Auto-Retry: PAY-9043 ($4.2k < $5k)",
    prompt: "Find why payment PAY-9043 failed and retry it",
  },
  {
    label: "Ambiguous: Acme Failure",
    prompt: "Find why Acme payment failed",
  },
  {
    label: "Last Month Report + CSV",
    prompt: "Prepare this report using last month's data and export csv",
  },
];

const CHAOS_OPTIONS: Array<{ value: ChaosFaultType; label: string }> = [
  { value: "none", label: "Chaos: Healthy" },
  { value: "gateway_timeout", label: "Chaos: Gateway Timeout (Retry)" },
  { value: "primary_trace_unavailable", label: "Chaos: Trace Outage (Fallback)" },
  { value: "downstream_mutation_failure", label: "Chaos: Downstream Failure (Rollback)" },
  { value: "verification_mismatch", label: "Chaos: Verify Mismatch" },
];

export function CommandBar() {
  const [input, setInput] = useState("");
  const [archOpen, setArchOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const {
    role,
    setRole,
    chaos,
    setChaos,
    dryRunMode,
    setDryRunMode,
    abacThresholdUsd,
    setAbacThresholdUsd,
    isExecuting,
    runIntent,
    inspectorOpen,
    setInspectorOpen,
    lastExecution,
    startGuidedTour,
    resetDemo,
  } = useWorkspaceStore();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isExecuting) return;
    await runIntent(input);
  };

  return (
    <header className="border-b border-zinc-800 bg-zinc-950/95 px-4 py-3 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600/20 text-indigo-400 ring-1 ring-indigo-500/40">
              <Terminal className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight text-zinc-100">
                  WebIntentOS
                </span>
                <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300 ring-1 ring-indigo-500/30">
                  KERNEL v1.0
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Intent-Native Operations Console
              </p>
            </div>
          </div>

          {/* Governance & Chaos Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs">
              <Shield className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-zinc-400">Role:</span>
              <select
                aria-label="Active RBAC Role"
                value={role}
                onChange={(e) => setRole(e.target.value as RoleId)}
                className="bg-transparent font-medium text-zinc-100 focus:outline-none"
              >
                {Object.values(ROLE_DEFINITIONS).map((r) => (
                  <option key={r.id} value={r.id} className="bg-zinc-900">
                    {r.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs">
              <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
              <span className="text-zinc-400">ABAC Limit:</span>
              <select
                aria-label="ABAC Auto-Approval Threshold"
                value={abacThresholdUsd}
                onChange={(e) => setAbacThresholdUsd(Number(e.target.value))}
                className="bg-transparent font-medium text-zinc-100 focus:outline-none"
              >
                <option value={1000} className="bg-zinc-900">
                  $1,000
                </option>
                <option value={5000} className="bg-zinc-900">
                  $5,000
                </option>
                <option value={20000} className="bg-zinc-900">
                  $20,000
                </option>
              </select>
            </label>

            <button
              type="button"
              onClick={() => setDryRunMode(!dryRunMode)}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                dryRunMode
                  ? "border-sky-500/60 bg-sky-500/15 text-sky-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>{dryRunMode ? "Dry-Run: ON" : "Dry-Run: OFF"}</span>
            </button>

            <label
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                chaos.fault !== "none"
                  ? "border-amber-500/50 bg-amber-500/10 text-amber-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-300"
              }`}
            >
              <AlertTriangle
                className={`h-3.5 w-3.5 ${
                  chaos.fault !== "none" ? "text-amber-400" : "text-zinc-500"
                }`}
              />
              <select
                aria-label="Chaos Fault Injection"
                value={chaos.fault}
                onChange={(e) =>
                  setChaos({ fault: e.target.value as ChaosFaultType })
                }
                className="bg-transparent font-medium focus:outline-none"
              >
                {CHAOS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-zinc-900 text-zinc-100">
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setInspectorOpen(!inspectorOpen)}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                inspectorOpen
                  ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              <span>Kernel Inspector</span>
            </button>

            <button
              type="button"
              disabled={isExecuting}
              onClick={() => void startGuidedTour()}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Guided Tour</span>
            </button>

            <button
              type="button"
              disabled={isExecuting}
              onClick={() => void resetDemo()}
              title="Reset SQLite Demo State"
              className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5 text-zinc-400" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={() => setArchOpen(true)}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
            >
              <HelpCircle className="h-3.5 w-3.5 text-indigo-400" />
              <span>How It Works</span>
            </button>
          </div>
        </div>
        <ArchitectureModal open={archOpen} onClose={() => setArchOpen(false)} />

        {/* Intent Input Bar */}
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Sparkles className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-indigo-400" />
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Express a goal (e.g. "Compare top 3 cloud storage plans under $500 by SLA" or "Find why PAY-9042 failed")...'
              className="w-full rounded-lg border border-zinc-700/80 bg-zinc-900 py-2.5 pr-16 pl-9 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
            <kbd className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
              ⌘K
            </kbd>
          </div>
          <button
            type="submit"
            disabled={isExecuting || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isExecuting ? "Executing..." : "Run Intent"}</span>
          </button>
        </form>

        {/* Quick Scenario Chips + Efficiency Telemetry */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-zinc-500">
              Scenarios:
            </span>
            {DEMO_INTENTS.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={isExecuting}
                onClick={() => {
                  setInput(item.prompt);
                  void runIntent(item.prompt);
                }}
                className="rounded-md border border-zinc-800 bg-zinc-900/80 px-2 py-1 text-[11px] text-zinc-300 transition hover:border-indigo-500/40 hover:bg-indigo-500/10 hover:text-indigo-200 disabled:opacity-50"
              >
                {item.label}
              </button>
            ))}
          </div>

          {lastExecution && lastExecution.dag.nodes.length > 0 && (
            <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-300 tabular-nums">
              <Zap className="h-3 w-3" />
              <span>
                {lastExecution.dag.intentStepsCount} DAG steps vs{" "}
                {lastExecution.dag.manualClicksBaseline} manual clicks (
                {lastExecution.dag.efficiencyGainPercent}% faster)
              </span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
