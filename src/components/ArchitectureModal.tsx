"use client";

import React, { useEffect, useRef } from "react";
import { Cpu, GitBranch, Layers, ShieldCheck, X } from "lucide-react";

interface ArchitectureModalProps {
  open: boolean;
  onClose: () => void;
}

export function ArchitectureModal({ open, onClose }: ArchitectureModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="arch-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-full max-w-2xl rounded-xl border border-zinc-700 bg-zinc-900 p-0 text-zinc-100 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600/20 text-indigo-400">
            <Cpu className="h-4 w-4" />
          </div>
          <div>
            <h1 id="arch-dialog-title" className="text-base font-semibold">
              WebIntentOS Kernel Architecture & Evaluator Guide
            </h1>
            <p className="text-xs text-zinc-400">
              Intent-native state manipulation — not a chatbot overlay
            </p>
          </div>
        </div>
        <button
          type="button"
          autoFocus
          onClick={onClose}
          aria-label="Close architecture guide"
          className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-4 px-5 py-4 text-xs leading-relaxed text-zinc-300">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex items-center gap-1.5 font-semibold text-indigo-300">
              <GitBranch className="h-3.5 w-3.5" />
              <span>1. Shortest-Path DAG Planner</span>
            </div>
            <p className="mt-1 text-zinc-400">
              Compiles user goals into typed Execution DAGs over declarative
              capabilities, skipping manual menu hops and streaming live node
              status via SSE.
            </p>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>2. RBAC + ABAC Policy Gate</span>
            </div>
            <p className="mt-1 text-zinc-400">
              Pre-flight checks block unauthorized roles (`Viewer`) before
              execution. `Finance Operator` auto-approves retries &lt; $5,000
              (`PAY-9043`) and gates ≥ $5,000 (`PAY-9042`) behind HITL approval.
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
          <div className="flex items-center gap-1.5 font-semibold text-sky-300">
            <Layers className="h-3.5 w-3.5" />
            <span>2-Minute Evaluator Walkthrough</span>
          </div>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-zinc-300">
            <li>
              Click <strong>Compare 3 Cloud SKUs &lt;$500</strong> to watch live
              state manipulation render the comparison matrix and calculate clicks
              saved.
            </li>
            <li>
              Click <strong>Cross-Domain: Recover PAY-9042 + CSV Report</strong>{" "}
              to trigger the HITL approval dialog (`$14,850 ≥ $5,000`), approve,
              and watch a 4-node cross-module DAG execute.
            </li>
            <li>
              Switch <strong>Chaos</strong> to <em>Trace Outage (Fallback)</em> and
              run a payment diagnosis to see automatic fallback to the Webhook
              Archive.
            </li>
            <li>
              Open <strong>Audit Ledger</strong>, click <strong>Replay Trace</strong>{" "}
              or <strong>Tamper Test</strong> to verify SHA-256 chain integrity.
            </li>
          </ol>
        </div>
      </div>

      <div className="flex justify-end border-t border-zinc-800 px-5 py-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
        >
          Got It
        </button>
      </div>
    </dialog>
  );
}
