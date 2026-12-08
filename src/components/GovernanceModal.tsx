"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ShieldAlert, X } from "lucide-react";
import { useWorkspaceStore } from "@/store/workspace-store";

export function GovernanceModal() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const {
    lastExecution,
    isExecuting,
    approvePendingWorkflow,
    submitClarification,
    dismissPausedWorkflow,
  } = useWorkspaceStore();

  const [answers, setAnswers] = useState<Record<string, string>>({});

  const isApproval = lastExecution?.status === "PAUSED_APPROVAL";
  const isClarification = lastExecution?.status === "PAUSED_CLARIFICATION";
  const shouldOpen = Boolean(isApproval || isClarification);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (shouldOpen && !dialog.open) {
      // Pre-select first option for clarification fields
      if (isClarification && lastExecution?.clarificationPrompt) {
        const defaults: Record<string, string> = {};
        for (const f of lastExecution.clarificationPrompt.fields) {
          if (f.options && f.options.length > 0) {
            defaults[f.key] = f.options[0].value;
          }
        }
        setAnswers(defaults);
      }
      dialog.showModal();
    } else if (!shouldOpen && dialog.open) {
      dialog.close();
    }
  }, [shouldOpen, isClarification, lastExecution]);

  const handleClose = () => {
    dialogRef.current?.close();
    dismissPausedWorkflow();
  };

  const pendingNode = isApproval
    ? lastExecution?.dag.nodes.find((n) =>
        lastExecution.pendingApprovalNodeIds.includes(n.id)
      )
    : null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="governance-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      className="m-auto w-full max-w-lg rounded-xl border border-zinc-700 bg-zinc-900 p-0 text-zinc-100 shadow-2xl"
    >
      <div className="border-b border-zinc-800 px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {isApproval ? (
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                <ShieldAlert className="h-5 w-5" />
              </div>
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
                <AlertCircle className="h-5 w-5" />
              </div>
            )}
            <div>
              <h1
                id="governance-dialog-title"
                className="text-base font-semibold text-zinc-100"
              >
                {isApproval
                  ? "Human-in-the-Loop Approval Required"
                  : "Clarification Needed to Construct Workflow"}
              </h1>
              <p className="text-xs text-zinc-400">
                {isApproval
                  ? "Sensitive state mutation paused by RBAC Policy Gate"
                  : lastExecution?.clarificationPrompt?.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close dialog"
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="space-y-4 px-5 py-4 text-sm">
        {isApproval && pendingNode && (
          <div className="space-y-3">
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              {pendingNode.policyReason}
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-zinc-500">Capability:</span>
                  <p className="font-mono text-zinc-200">
                    {pendingNode.capabilityId}
                  </p>
                </div>
                <div>
                  <span className="text-zinc-500">Risk Tier:</span>
                  <p className="font-medium text-amber-300">
                    {pendingNode.riskTier}
                  </p>
                </div>
              </div>
              <div className="mt-2">
                <span className="text-zinc-500">Payload:</span>
                <pre className="mt-1 overflow-x-auto rounded bg-zinc-900 p-2 font-mono text-[11px] text-zinc-300">
                  {JSON.stringify(pendingNode.input, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        )}

        {isClarification && lastExecution?.clarificationPrompt && (
          <div className="space-y-3">
            {lastExecution.clarificationPrompt.fields.map((field) => (
              <div key={field.key} className="space-y-1.5">
                <label className="block text-xs font-medium text-zinc-300">
                  {field.label}
                </label>
                {field.type === "select" && field.options ? (
                  <div className="space-y-1.5">
                    {field.options.map((opt) => (
                      <label
                        key={opt.value}
                        className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
                          answers[field.key] === opt.value
                            ? "border-indigo-500 bg-indigo-500/15 text-indigo-100"
                            : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={field.key}
                            value={opt.value}
                            checked={answers[field.key] === opt.value}
                            onChange={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [field.key]: opt.value,
                              }))
                            }
                            className="accent-indigo-500"
                          />
                          <span className="font-medium">{opt.label}</span>
                        </span>
                        {opt.meta && (
                          <span className="text-[11px] text-zinc-400">
                            {opt.meta}
                          </span>
                        )}
                      </label>
                    ))}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={answers[field.key] ?? ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    placeholder={field.placeholder}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-5 py-3">
        <button
          type="button"
          autoFocus
          onClick={handleClose}
          className="rounded-lg border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
        >
          Cancel
        </button>
        {isApproval ? (
          <button
            type="button"
            disabled={isExecuting}
            onClick={() => void approvePendingWorkflow()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Approve & Execute</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={isExecuting}
            onClick={() => void submitClarification(answers)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Continue Workflow</span>
          </button>
        )}
      </div>
    </dialog>
  );
}
