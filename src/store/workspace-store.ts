"use client";

import { create } from "zustand";
import type {
  AppRuntimeState,
  AuditLogEntry,
  CapabilityMetadata,
  ChaosConfig,
  ExecutionResult,
  ExecutionStreamEvent,
  NodeExecutionStatus,
  RoleId,
  StepExecutionRecord,
  WorkflowDAG,
  WorkspaceTab,
} from "@/kernel/types";

interface WorkspaceStore {
  hydrated: boolean;
  isExecuting: boolean;
  inspectorOpen: boolean;
  role: RoleId;
  actorName: string;
  chaos: ChaosConfig;
  dryRunMode: boolean;
  abacThresholdUsd: number;
  runtimeState: AppRuntimeState;
  capabilities: CapabilityMetadata[];
  liveNodeStatuses: Record<string, NodeExecutionStatus>;
  liveRecoveryNotes: string[];
  lastExecution: ExecutionResult | null;
  auditLogs: AuditLogEntry[];
  chainVerification: { valid: boolean; totalEntries: number; brokenAtId?: string };
  errorBanner: string | null;

  hydrate: () => Promise<void>;
  setRole: (role: RoleId) => void;
  setChaos: (chaos: ChaosConfig) => void;
  setDryRunMode: (dryRun: boolean) => void;
  setAbacThresholdUsd: (amount: number) => void;
  setInspectorOpen: (open: boolean) => void;
  clearError: () => void;

  // Manual UI actions (operating on the exact same AppRuntimeState)
  setActiveTab: (tab: WorkspaceTab) => void;
  setCatalogSearch: (q: string) => void;
  setCatalogCategory: (cat: string) => void;
  toggleCompareProduct: (id: string) => void;
  setComparisonMatrixVisible: (visible: boolean) => void;
  setPaymentFilter: (
    status: AppRuntimeState["payments"]["statusFilter"]
  ) => void;
  selectPayment: (id: string | null) => void;

  // Intent Kernel actions (SSE streaming)
  runIntent: (
    rawIntent: string,
    opts?: {
      clarificationAnswers?: Record<string, string>;
      approvedNodeIds?: string[];
      dryRunOverride?: boolean;
    }
  ) => Promise<void>;
  commitDryRun: () => Promise<void>;
  approvePendingWorkflow: () => Promise<void>;
  submitClarification: (answers: Record<string, string>) => Promise<void>;
  dismissPausedWorkflow: () => void;

  // Audit Time-Travel Replay & Tamper Demo
  replayAuditEntry: (entry: AuditLogEntry) => void;
  toggleTamperAudit: (id: string) => Promise<void>;

  // Demo Reset & Guided Judge Tour
  tourStep: number | null;
  resetDemo: () => Promise<void>;
  startGuidedTour: () => Promise<void>;
  nextTourStep: () => Promise<void>;
  exitGuidedTour: () => void;
}

const EMPTY_STATE: AppRuntimeState = {
  activeTab: "catalog",
  catalog: {
    searchQuery: "",
    categoryFilter: "All",
    maxPriceUsd: null,
    sortBy: "price",
    selectedCompareIds: [],
    products: [],
    comparisonMatrixVisible: false,
  },
  payments: {
    statusFilter: "ALL",
    searchQuery: "",
    selectedPaymentId: null,
    diagnosticsLoadedForId: null,
    diagnosticSource: null,
    records: [],
  },
  reports: {
    period: "last_month",
    activeReport: null,
    lastExportedFormat: null,
    lastExportedAt: null,
    exportedPayload: null,
    history: [],
  },
};

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  hydrated: false,
  isExecuting: false,
  inspectorOpen: true,
  role: "finance_operator",
  actorName: "Alex Rivera",
  chaos: { fault: "none" },
  dryRunMode: false,
  abacThresholdUsd: 5000,
  runtimeState: EMPTY_STATE,
  capabilities: [],
  liveNodeStatuses: {},
  liveRecoveryNotes: [],
  lastExecution: null,
  auditLogs: [],
  chainVerification: { valid: true, totalEntries: 0 },
  errorBanner: null,
  tourStep: null,

  async hydrate() {
    try {
      const [stateRes, capRes] = await Promise.all([
        fetch("/api/state", { cache: "no-store" }),
        fetch("/api/capabilities", { cache: "no-store" }),
      ]);
      if (!stateRes.ok) throw new Error("Failed to hydrate workspace state");
      const data = (await stateRes.json()) as {
        state: AppRuntimeState;
        auditLogs: AuditLogEntry[];
        chainVerification: { valid: boolean; totalEntries: number; brokenAtId?: string };
      };
      const capData = capRes.ok
        ? ((await capRes.json()) as { capabilities: CapabilityMetadata[] })
        : { capabilities: [] };
      set({
        hydrated: true,
        runtimeState: data.state,
        auditLogs: data.auditLogs,
        chainVerification: data.chainVerification,
        capabilities: capData.capabilities,
      });
    } catch (err) {
      set({
        hydrated: true,
        errorBanner: err instanceof Error ? err.message : "Hydration error",
      });
    }
  },

  setRole(role) {
    set({ role });
  },

  setChaos(chaos) {
    set({ chaos });
  },

  setDryRunMode(dryRunMode) {
    set({ dryRunMode });
  },

  setAbacThresholdUsd(abacThresholdUsd) {
    set({ abacThresholdUsd });
  },

  setInspectorOpen(open) {
    set({ inspectorOpen: open });
  },

  clearError() {
    set({ errorBanner: null });
  },

  setActiveTab(tab) {
    set((s) => ({
      runtimeState: { ...s.runtimeState, activeTab: tab },
    }));
  },

  setCatalogSearch(searchQuery) {
    set((s) => ({
      runtimeState: {
        ...s.runtimeState,
        catalog: { ...s.runtimeState.catalog, searchQuery },
      },
    }));
  },

  setCatalogCategory(categoryFilter) {
    set((s) => ({
      runtimeState: {
        ...s.runtimeState,
        catalog: { ...s.runtimeState.catalog, categoryFilter },
      },
    }));
  },

  toggleCompareProduct(id) {
    set((s) => {
      const current = s.runtimeState.catalog.selectedCompareIds;
      const exists = current.includes(id);
      const nextIds = exists
        ? current.filter((x) => x !== id)
        : [...current, id].slice(0, 4);
      return {
        runtimeState: {
          ...s.runtimeState,
          catalog: {
            ...s.runtimeState.catalog,
            selectedCompareIds: nextIds,
            comparisonMatrixVisible: nextIds.length >= 2,
          },
        },
      };
    });
  },

  setComparisonMatrixVisible(visible) {
    set((s) => ({
      runtimeState: {
        ...s.runtimeState,
        catalog: {
          ...s.runtimeState.catalog,
          comparisonMatrixVisible: visible,
        },
      },
    }));
  },

  setPaymentFilter(statusFilter) {
    set((s) => ({
      runtimeState: {
        ...s.runtimeState,
        payments: { ...s.runtimeState.payments, statusFilter },
      },
    }));
  },

  selectPayment(id) {
    set((s) => ({
      runtimeState: {
        ...s.runtimeState,
        payments: {
          ...s.runtimeState.payments,
          selectedPaymentId: id,
          diagnosticsLoadedForId: id,
          diagnosticSource: id ? "primary_gateway" : null,
        },
      },
    }));
  },

  async runIntent(rawIntent, opts) {
    const trimmed = rawIntent.trim();
    if (!trimmed) return;
    set({
      isExecuting: true,
      errorBanner: null,
      inspectorOpen: true,
      liveNodeStatuses: {},
      liveRecoveryNotes: [],
    });

    try {
      const { role, actorName, runtimeState, chaos, dryRunMode, abacThresholdUsd } = get();
      const effectiveDryRun = opts?.dryRunOverride ?? dryRunMode;
      const res = await fetch("/api/intent/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawIntent: trimmed,
          role,
          actorName,
          currentState: runtimeState,
          chaos,
          dryRun: effectiveDryRun,
          abacThresholdUsd,
          approvedNodeIds: opts?.approvedNodeIds,
          clarificationAnswers: opts?.clarificationAnswers,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error ?? "Intent stream failed");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const line = frame
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!line) continue;

          const event = JSON.parse(line.slice(6)) as
            | ExecutionStreamEvent
            | { type: "error"; error: string };

          if (event.type === "error") {
            throw new Error(event.error);
          }

          if (event.type === "dag_planned") {
            const initialStatuses: Record<string, NodeExecutionStatus> = {};
            for (const n of event.dag.nodes) {
              initialStatuses[n.id] =
                n.policyStatus === "DENIED" ? "BLOCKED_POLICY" : "PENDING";
            }
            set({
              liveNodeStatuses: initialStatuses,
              lastExecution: {
                traceId: "STREAMING",
                dagId: event.dag.dagId,
                status: "COMPLETED",
                role,
                actorName,
                rawIntent: trimmed,
                dag: event.dag,
                steps: [],
                finalState: get().runtimeState,
                totalDiff: [],
                pendingApprovalNodeIds: [],
                recoveryEvents: [],
                totalDurationMs: 0,
              },
            });
          } else if (event.type === "step_started") {
            set((s) => ({
              liveNodeStatuses: {
                ...s.liveNodeStatuses,
                [event.nodeId]: "RUNNING",
              },
            }));
          } else if (event.type === "step_retrying") {
            set((s) => ({
              liveNodeStatuses: {
                ...s.liveNodeStatuses,
                [event.nodeId]: "RETRYING",
              },
              liveRecoveryNotes: [
                ...s.liveRecoveryNotes,
                `Retrying ${event.nodeId} (attempt ${event.attempt}): ${event.reason}`,
              ],
            }));
          } else if (event.type === "step_fallback") {
            set((s) => ({
              liveRecoveryNotes: [
                ...s.liveRecoveryNotes,
                `Fallback routed ${event.nodeId} → ${event.fallbackCapabilityId}`,
              ],
            }));
          } else if (event.type === "step_completed") {
            set((s) => ({
              runtimeState: effectiveDryRun ? s.runtimeState : event.state,
              liveNodeStatuses: {
                ...s.liveNodeStatuses,
                [event.step.nodeId]: event.step.status,
              },
              lastExecution: s.lastExecution
                ? {
                    ...s.lastExecution,
                    steps: [...s.lastExecution.steps, event.step],
                  }
                : null,
            }));
          } else if (event.type === "workflow_finished") {
            set({
              isExecuting: false,
              runtimeState: effectiveDryRun
                ? get().runtimeState
                : event.result.finalState,
              lastExecution: event.result,
              auditLogs: event.auditLogs ?? get().auditLogs,
              chainVerification:
                event.chainVerification ?? get().chainVerification,
            });
          }
        }
      }

      set({ isExecuting: false });
    } catch (err) {
      set({
        isExecuting: false,
        errorBanner: err instanceof Error ? err.message : "Execution error",
      });
    }
  },

  async approvePendingWorkflow() {
    const last = get().lastExecution;
    if (!last || last.status !== "PAUSED_APPROVAL") return;
    await get().runIntent(last.rawIntent, {
      approvedNodeIds: last.pendingApprovalNodeIds,
    });
  },

  async commitDryRun() {
    const last = get().lastExecution;
    if (!last || !last.dryRun) return;
    set({ dryRunMode: false });
    await get().runIntent(last.rawIntent, {
      dryRunOverride: false,
    });
  },

  async submitClarification(answers) {
    const last = get().lastExecution;
    if (!last || last.status !== "PAUSED_CLARIFICATION") return;
    await get().runIntent(last.rawIntent, {
      clarificationAnswers: answers,
    });
  },

  dismissPausedWorkflow() {
    set((s) => ({
      lastExecution: s.lastExecution
        ? { ...s.lastExecution, status: "FAILED" }
        : null,
    }));
  },

  replayAuditEntry(entry) {
    const dag = JSON.parse(entry.dagJson) as WorkflowDAG;
    const steps = JSON.parse(entry.stepsJson) as StepExecutionRecord[];
    const totalDiff = JSON.parse(entry.stateDiffJson);

    const liveNodeStatuses: Record<string, NodeExecutionStatus> = {};
    for (const s of steps) {
      liveNodeStatuses[s.nodeId] = s.status;
    }

    set({
      inspectorOpen: true,
      liveNodeStatuses,
      lastExecution: {
        traceId: entry.traceId,
        dagId: dag.dagId,
        status: entry.status,
        role: entry.role,
        actorName: entry.actorName,
        rawIntent: entry.rawIntent,
        dag,
        steps,
        finalState: get().runtimeState,
        totalDiff,
        pendingApprovalNodeIds: [],
        recoveryEvents: [],
        auditEntryId: entry.id,
        auditHash: entry.entryHash,
        totalDurationMs: entry.durationMs,
      },
    });
  },

  async toggleTamperAudit(id) {
    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error("Tamper test request failed");
      const data = (await res.json()) as {
        entries: AuditLogEntry[];
        verification: { valid: boolean; totalEntries: number; brokenAtId?: string };
      };
      set({
        auditLogs: data.entries,
        chainVerification: data.verification,
      });
    } catch (err) {
      set({
        errorBanner: err instanceof Error ? err.message : "Tamper test error",
      });
    }
  },

  async resetDemo() {
    try {
      const res = await fetch("/api/state", { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to reset demo database");
      const data = (await res.json()) as {
        state: AppRuntimeState;
        auditLogs: AuditLogEntry[];
        chainVerification: { valid: boolean; totalEntries: number; brokenAtId?: string };
      };
      set({
        runtimeState: data.state,
        auditLogs: data.auditLogs,
        chainVerification: data.chainVerification,
        lastExecution: null,
        liveNodeStatuses: {},
        liveRecoveryNotes: [],
        chaos: { fault: "none" },
        dryRunMode: false,
        role: "finance_operator",
        abacThresholdUsd: 5000,
        tourStep: null,
        errorBanner: null,
      });
    } catch (err) {
      set({
        errorBanner: err instanceof Error ? err.message : "Reset error",
      });
    }
  },

  async startGuidedTour() {
    await get().resetDemo();
    set({ tourStep: 0 });
    await get().runIntent(
      "Compare top 3 cloud storage plans under $500 and prepare last month's CSV report"
    );
  },

  async nextTourStep() {
    const cur = get().tourStep;
    if (cur === null) return;
    const next = cur + 1;

    if (next === 1) {
      set({ tourStep: 1, dryRunMode: true });
      await get().runIntent("Find why payment PAY-9043 failed and retry it", {
        dryRunOverride: true,
      });
    } else if (next === 2) {
      set({
        tourStep: 2,
        dryRunMode: false,
        chaos: { fault: "primary_trace_unavailable" },
      });
      await get().runIntent("Find why payment PAY-9042 failed", {
        dryRunOverride: false,
      });
    } else if (next === 3) {
      set({
        tourStep: 3,
        chaos: { fault: "none" },
      });
      await get().runIntent("Open compliance audit ledger", {
        dryRunOverride: false,
      });
    } else {
      set({ tourStep: null });
    }
  },

  exitGuidedTour() {
    set({ tourStep: null, chaos: { fault: "none" }, dryRunMode: false });
  },
}));
