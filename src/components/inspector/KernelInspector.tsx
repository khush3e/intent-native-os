"use client";

import React, { useMemo, useState } from "react";
import {
  Background,
  Controls,
  type Edge,
  type Node,
  ReactFlow,
} from "@xyflow/react";
import {
  BookOpen,
  CheckCircle2,
  FlaskConical,
  GitBranch,
  Layers,
  Play,
  ShieldAlert,
  Sparkles,
  Wrench,
} from "lucide-react";
import { useWorkspaceStore } from "@/store/workspace-store";

export function KernelInspector() {
  const {
    lastExecution,
    inspectorOpen,
    liveNodeStatuses,
    liveRecoveryNotes,
    capabilities,
    commitDryRun,
    isExecuting,
  } = useWorkspaceStore();
  const [tab, setTab] = useState<"dag" | "steps" | "diff" | "registry">("dag");

  const { flowNodes, flowEdges } = useMemo(() => {
    if (!lastExecution) {
      return { flowNodes: [] as Node[], flowEdges: [] as Edge[] };
    }

    const stepMap = new Map(lastExecution.steps.map((s) => [s.nodeId, s]));
    const depthMap = new Map<string, number>();
    const getDepth = (nodeId: string): number => {
      if (depthMap.has(nodeId)) return depthMap.get(nodeId)!;
      const node = lastExecution.dag.nodes.find((n) => n.id === nodeId);
      if (!node || node.dependsOn.length === 0) {
        depthMap.set(nodeId, 0);
        return 0;
      }
      const d = 1 + Math.max(...node.dependsOn.map((dep) => getDepth(dep)));
      depthMap.set(nodeId, d);
      return d;
    };

    const layerCounts = new Map<number, number>();
    const layerIndices = new Map<string, number>();
    for (const n of lastExecution.dag.nodes) {
      const d = getDepth(n.id);
      const col = layerCounts.get(d) ?? 0;
      layerIndices.set(n.id, col);
      layerCounts.set(d, col + 1);
    }

    const nodes: Node[] = lastExecution.dag.nodes.map((n) => {
      const step = stepMap.get(n.id);
      const depth = getDepth(n.id);
      const col = layerIndices.get(n.id) ?? 0;
      const colsInDepth = layerCounts.get(depth) ?? 1;
      const nodeWidth = colsInDepth > 1 ? 210 : 300;
      const xPos = colsInDepth > 1 ? col * 228 + 12 : 24;

      const status =
        liveNodeStatuses[n.id] ??
        step?.status ??
        (n.policyStatus === "DENIED" ? "BLOCKED_POLICY" : "PENDING");

      const borderColor =
        status === "COMPLETED"
          ? "#10b981"
          : status === "RECOVERED"
            ? "#38bdf8"
            : status === "RUNNING"
              ? "#818cf8"
              : status === "RETRYING"
                ? "#f59e0b"
                : status === "BLOCKED_POLICY" || status === "FAILED"
                  ? "#f43f5e"
                  : status === "WAITING_APPROVAL"
                    ? "#f59e0b"
                    : "#52525b";

      return {
        id: n.id,
        position: { x: xPos, y: depth * 116 + 16 },
        data: {
          label: (
            <div className="text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] text-zinc-400">
                  {n.capabilityId}
                </span>
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase"
                  style={{
                    backgroundColor: `${borderColor}22`,
                    color: borderColor,
                  }}
                >
                  {status}
                </span>
              </div>
              <div className="mt-0.5 text-xs font-semibold text-zinc-100">
                {n.label}
              </div>
              {n.policyReason && (
                <div className="mt-0.5 truncate text-[10px] text-zinc-400">
                  {n.policyReason}
                </div>
              )}
              {step?.fallbackUsed && (
                <div className="mt-0.5 text-[10px] text-sky-300">
                  Fallback → {step.fallbackUsed}
                </div>
              )}
            </div>
          ),
        },
        style: {
          width: nodeWidth,
          background: "#18181b",
          border: `1.5px solid ${borderColor}`,
          borderRadius: 10,
          padding: 10,
          color: "#f4f4f5",
          boxShadow:
            status === "RUNNING" ? `0 0 14px ${borderColor}55` : undefined,
        },
      };
    });

    const edges: Edge[] = [];
    for (const n of lastExecution.dag.nodes) {
      for (const dep of n.dependsOn) {
        const depStatus = liveNodeStatuses[dep];
        edges.push({
          id: `${dep}->${n.id}`,
          source: dep,
          target: n.id,
          animated: depStatus === "RUNNING" || depStatus === "COMPLETED",
          style: { stroke: "#6366f1", strokeWidth: 2 },
        });
      }
    }

    return { flowNodes: nodes, flowEdges: edges };
  }, [lastExecution, liveNodeStatuses]);

  if (!inspectorOpen) return null;

  const mergedRecoveryEvents =
    lastExecution?.recoveryEvents.length
      ? lastExecution.recoveryEvents
      : liveRecoveryNotes;

  return (
    <aside
      aria-label="WebIntentOS Kernel Inspector"
      className="flex w-full flex-col border-t border-zinc-800 bg-zinc-950/95 lg:w-[420px] lg:border-t-0 lg:border-l"
    >
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-400" />
          <h2 className="text-xs font-semibold tracking-wider text-zinc-200 uppercase">
            OS Kernel Execution Trace
          </h2>
        </div>
        {lastExecution && (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              lastExecution.traceId === "STREAMING"
                ? "bg-indigo-500/20 text-indigo-300"
                : lastExecution.status === "COMPLETED"
                  ? "bg-emerald-500/15 text-emerald-300"
                  : lastExecution.status === "BLOCKED_PERMISSION"
                    ? "bg-rose-500/15 text-rose-300"
                    : "bg-amber-500/15 text-amber-300"
            }`}
          >
            {lastExecution.traceId === "STREAMING"
              ? "STREAMING"
              : lastExecution.status}
          </span>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="flex overflow-x-auto border-b border-zinc-800 px-2 pt-2 text-xs">
        {(
          [
            { id: "dag", label: "DAG", icon: GitBranch },
            { id: "steps", label: "Verify", icon: CheckCircle2 },
            { id: "diff", label: "Diff", icon: Layers },
            { id: "registry", label: `Registry (${capabilities.length})`, icon: BookOpen },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-1.5 border-b-2 px-2.5 py-2 font-medium whitespace-nowrap transition ${
                tab === item.id
                  ? "border-indigo-500 text-indigo-300"
                  : "border-transparent text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {tab === "registry" ? (
          <div className="space-y-2.5">
            <p className="text-[11px] text-zinc-400">
              Declarative capability contracts registered in the WebIntentOS kernel.
            </p>
            {capabilities.map((cap) => (
              <div
                key={cap.id}
                className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-indigo-300">
                    {cap.id}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                      cap.riskTier === "MUTATE_SENSITIVE"
                        ? "bg-amber-500/15 text-amber-300"
                        : cap.riskTier === "MUTATE_SAFE"
                          ? "bg-sky-500/15 text-sky-300"
                          : "bg-zinc-800 text-zinc-300"
                    }`}
                  >
                    {cap.riskTier}
                  </span>
                </div>
                <div className="mt-0.5 font-medium text-zinc-100">{cap.label}</div>
                <p className="mt-0.5 text-[11px] text-zinc-400">{cap.description}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10px] text-zinc-400">
                  <span className="rounded bg-zinc-950 px-1.5 py-0.5">
                    perm: {cap.requiredPermission}
                  </span>
                  {cap.supportsRetry && (
                    <span className="rounded bg-sky-500/10 px-1.5 py-0.5 text-sky-300">
                      auto-retry
                    </span>
                  )}
                  {cap.supportsRollback && (
                    <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300">
                      rollback
                    </span>
                  )}
                  {cap.fallbackCapabilityId && (
                    <span className="rounded bg-indigo-500/10 px-1.5 py-0.5 text-indigo-300">
                      fallback: {cap.fallbackCapabilityId}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : !lastExecution ? (
          <div className="flex h-64 flex-col items-center justify-center text-center text-xs text-zinc-500">
            <GitBranch className="mb-2 h-7 w-7 text-zinc-700" />
            <p>
              Run any intent above to stream live DAG execution, RBAC/ABAC checks,
              and JSON-Patch state diffs.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Dry-Run Blast Radius Banner */}
            {lastExecution.dryRun && (
              <div className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-xs text-sky-100">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-sky-300">
                    <FlaskConical className="h-4 w-4" />
                    <span>Shadow Dry-Run Preview</span>
                  </span>
                  <button
                    type="button"
                    disabled={isExecuting}
                    onClick={() => void commitDryRun()}
                    className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-sky-500 disabled:opacity-50"
                  >
                    <Play className="h-3 w-3" />
                    <span>Commit Plan</span>
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-sky-200/80">
                  Simulated {lastExecution.totalDiff.length} state patch(es) in
                  ephemeral memory. Zero DB or audit mutations committed.
                </p>
              </div>
            )}

            {/* Shortest-Path Pruning Info */}
            {lastExecution.dag.prunedSteps &&
              lastExecution.dag.prunedSteps.length > 0 && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                  <div className="font-semibold text-emerald-300">
                    Shortest-Path Pruning ({lastExecution.dag.prunedSteps.length}{" "}
                    skipped)
                  </div>
                  <ul className="mt-1 space-y-0.5 text-[11px]">
                    {lastExecution.dag.prunedSteps.map((ps, idx) => (
                      <li key={idx}>
                        • <span className="font-mono">{ps.capabilityId}</span>:{" "}
                        {ps.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

            {/* Blocked Policy Alert */}
            {lastExecution.dag.blockedReasons.length > 0 && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                  <ShieldAlert className="h-4 w-4" />
                  <span>Pre-Flight RBAC Policy Denied</span>
                </div>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px]">
                  {lastExecution.dag.blockedReasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Self-Healing Recovery Events */}
            {mergedRecoveryEvents.length > 0 && (
              <div className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-xs text-sky-200">
                <div className="flex items-center gap-1.5 font-semibold text-sky-300">
                  <Wrench className="h-3.5 w-3.5" />
                  <span>Self-Healing Recovery Log</span>
                </div>
                <ul className="mt-1.5 space-y-1 text-[11px]">
                  {mergedRecoveryEvents.map((ev, idx) => (
                    <li key={idx}>• {ev}</li>
                  ))}
                </ul>
              </div>
            )}

            {tab === "dag" && (
              <div className="h-[360px] overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/60">
                <ReactFlow
                  nodes={flowNodes}
                  edges={flowEdges}
                  fitView
                  nodesDraggable={false}
                  nodesConnectable={false}
                  proOptions={{ hideAttribution: true }}
                >
                  <Background color="#27272a" gap={16} />
                  <Controls showInteractive={false} />
                </ReactFlow>
              </div>
            )}

            {tab === "steps" && (
              <div className="space-y-2.5">
                {lastExecution.steps.map((s) => {
                  const totalMs = Math.max(1, lastExecution.totalDurationMs);
                  const widthPct = Math.min(
                    100,
                    Math.max(12, Math.round((s.durationMs / totalMs) * 100))
                  );
                  return (
                    <div
                      key={s.nodeId}
                      className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-zinc-100">
                          {s.label}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                          {s.durationMs}ms · {s.attempts} attempt(s)
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className={`h-full rounded-full ${
                            s.verificationPassed
                              ? "bg-emerald-500"
                              : "bg-rose-500"
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                      <div className="mt-1.5 font-mono text-[10px] text-indigo-300">
                        Assert: {s.verificationAssertion} (
                        {s.verificationPassed ? "PASS" : "FAIL"})
                      </div>
                      {s.errorMessage && (
                        <div className="mt-1 text-[11px] text-rose-300">
                          {s.errorMessage}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {tab === "diff" && (
              <div>
                <div className="mb-2 flex items-center justify-between text-[11px] text-zinc-400">
                  <span>RFC 6902 JSON-Patch Operations</span>
                  <span className="font-mono">{lastExecution.totalDiff.length} ops</span>
                </div>
                <pre className="max-h-[340px] overflow-auto rounded-lg border border-zinc-800 bg-zinc-900 p-3 font-mono text-[11px] text-emerald-300">
                  {JSON.stringify(lastExecution.totalDiff, null, 2)}
                </pre>
              </div>
            )}

            {/* Trace Footer */}
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-2.5 font-mono text-[10px] text-zinc-400">
              <div>Trace: {lastExecution.traceId}</div>
              <div>
                Intent: {lastExecution.dag.goal.intentType} (
                {lastExecution.dag.goal.interpreterSource})
              </div>
              {lastExecution.auditEntryId && (
                <div className="truncate text-emerald-400">
                  Audit: {lastExecution.auditEntryId} ·{" "}
                  {lastExecution.auditHash?.slice(0, 16)}...
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
