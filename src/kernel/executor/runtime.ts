import crypto from "node:crypto";
import { compare as jsonPatchCompare } from "fast-json-patch";
import { CAPABILITY_REGISTRY } from "../capabilities/registry";
import { appendAuditLog } from "../db/audit";
import type {
  AppRuntimeState,
  CapabilityContext,
  ChaosConfig,
  ExecutionResult,
  ExecutionStreamEvent,
  GeneratedReport,
  GatewayHop,
  PaymentRecord,
  RoleId,
  StepExecutionRecord,
  WorkflowDAG,
  WorkflowNode,
} from "../types";

export interface ExecuteWorkflowOptions {
  dag: WorkflowDAG;
  initialState: AppRuntimeState;
  role: RoleId;
  actorName: string;
  chaos?: ChaosConfig;
  approvedNodeIds?: Set<string>;
  contextBuilders: Omit<CapabilityContext, "role" | "actorName" | "chaos" | "attempt">;
  skipAudit?: boolean;
  dryRun?: boolean;
  onEvent?: (event: ExecutionStreamEvent) => void | Promise<void>;
  stepDelayMs?: number;
}

interface CompletedRollbackEntry {
  node: WorkflowNode;
  snapshot: unknown;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createShadowContextBuilders(
  base: ExecuteWorkflowOptions["contextBuilders"]
): ExecuteWorkflowOptions["contextBuilders"] {
  const shadowPayments: PaymentRecord[] = structuredClone(base.readPayments());
  const shadowReports: GeneratedReport[] = structuredClone(base.listReports());

  return {
    readProducts: () => structuredClone(base.readProducts()),
    readPayments: () => structuredClone(shadowPayments),
    updatePaymentStatus: (
      paymentId: string,
      nextStatus: PaymentRecord["status"],
      extraHop?: GatewayHop
    ) => {
      const idx = shadowPayments.findIndex((p) => p.id === paymentId);
      if (idx === -1) return null;
      const existing = shadowPayments[idx];
      const updated: PaymentRecord = {
        ...existing,
        status: nextStatus,
        recoverable:
          nextStatus === "FAILED"
            ? existing.failureCode !== "ERR_CARD_EXPIRED"
            : false,
        gatewayTrace: extraHop
          ? [...existing.gatewayTrace, extraHop]
          : existing.gatewayTrace,
      };
      shadowPayments[idx] = updated;
      return structuredClone(updated);
    },
    saveReport: (report: GeneratedReport) => {
      shadowReports.unshift(structuredClone(report));
    },
    listReports: () => structuredClone(shadowReports),
  };
}

function computeTopologicalLayers(nodes: WorkflowNode[]): WorkflowNode[][] {
  const remaining = new Map(nodes.map((n) => [n.id, n]));
  const completed = new Set<string>();
  const layers: WorkflowNode[][] = [];

  while (remaining.size > 0) {
    const wave: WorkflowNode[] = [];
    for (const node of remaining.values()) {
      if (node.dependsOn.every((dep) => completed.has(dep))) {
        wave.push(node);
      }
    }
    if (wave.length === 0) {
      // Fallback for any malformed cycle: push remaining linearly
      layers.push(Array.from(remaining.values()));
      break;
    }
    layers.push(wave);
    for (const w of wave) {
      remaining.delete(w.id);
      completed.add(w.id);
    }
  }

  return layers;
}

function mergeDomainState(
  base: AppRuntimeState,
  candidate: AppRuntimeState,
  domain: WorkflowNode["domain"]
): AppRuntimeState {
  const next = structuredClone(base);
  next.activeTab = candidate.activeTab;
  if (domain === "catalog") {
    next.catalog = structuredClone(candidate.catalog);
  } else if (domain === "payments") {
    next.payments = structuredClone(candidate.payments);
  } else if (domain === "reports") {
    next.reports = structuredClone(candidate.reports);
  }
  return next;
}

export async function executeWorkflowDAG(
  opts: ExecuteWorkflowOptions
): Promise<ExecutionResult> {
  const startTime = Date.now();
  const isDryRun = Boolean(opts.dryRun);
  const traceId = `${isDryRun ? "DRY" : "TRC"}-${crypto
    .randomUUID()
    .slice(0, 8)
    .toUpperCase()}`;
  const chaos: ChaosConfig = opts.chaos ?? { fault: "none" };
  const approvedSet = opts.approvedNodeIds ?? new Set<string>();
  const recoveryEvents: string[] = [];
  const steps: StepExecutionRecord[] = [];
  const rollbackStack: CompletedRollbackEntry[] = [];

  const activeContextBuilders = isDryRun
    ? createShadowContextBuilders(opts.contextBuilders)
    : opts.contextBuilders;

  let currentState = structuredClone(opts.initialState);
  const initialSnapshot = structuredClone(opts.initialState);

  const emit = async (event: ExecutionStreamEvent) => {
    if (opts.onEvent) {
      await opts.onEvent(event);
    }
  };

  await emit({ type: "dag_planned", dag: opts.dag });

  const finalize = (
    status: ExecutionResult["status"],
    extra: Partial<ExecutionResult> = {}
  ): ExecutionResult => {
    const totalDiff = jsonPatchCompare(initialSnapshot, currentState);
    const totalDurationMs = Math.max(1, Date.now() - startTime);
    const result: ExecutionResult = {
      traceId,
      dagId: opts.dag.dagId,
      dryRun: isDryRun,
      status,
      role: opts.role,
      actorName: opts.actorName,
      rawIntent: opts.dag.goal.rawIntent,
      dag: opts.dag,
      steps,
      finalState: currentState,
      totalDiff,
      pendingApprovalNodeIds: extra.pendingApprovalNodeIds ?? [],
      clarificationPrompt: extra.clarificationPrompt,
      recoveryEvents,
      totalDurationMs,
    };

    if (!opts.skipAudit && !isDryRun) {
      const entry = appendAuditLog(result);
      result.auditEntryId = entry.id;
      result.auditHash = entry.entryHash;
    }

    return result;
  };

  // 1. Ambiguity / Clarification Gate
  if (opts.dag.goal.ambiguities.length > 0) {
    return finalize("PAUSED_CLARIFICATION", {
      clarificationPrompt: {
        message: opts.dag.goal.summary,
        fields: opts.dag.goal.ambiguities,
      },
    });
  }

  // 2. Pre-flight Permission Gate
  if (!opts.dag.preflightPassed) {
    for (const node of opts.dag.nodes) {
      const now = new Date().toISOString();
      steps.push({
        nodeId: node.id,
        capabilityId: node.capabilityId,
        label: node.label,
        status: node.policyStatus === "DENIED" ? "BLOCKED_POLICY" : "PENDING",
        attempts: 0,
        durationMs: 0,
        startedAt: now,
        finishedAt: now,
        input: node.input,
        outputSummary:
          node.policyStatus === "DENIED"
            ? node.policyReason ?? "Blocked by RBAC policy"
            : "Skipped due to pre-flight policy failure",
        verificationAssertion: "Pre-flight RBAC policy check",
        verificationPassed: false,
        stateDiff: [],
        errorMessage: node.policyReason,
      });
    }
    return finalize("BLOCKED_PERMISSION");
  }

  // 3. Execute DAG in Topological Layers (enabling concurrent fan-out branches)
  const layers = computeTopologicalLayers(opts.dag.nodes);

  for (const layer of layers) {
    const approvalNode = layer.find(
      (n) => n.policyStatus === "REQUIRES_APPROVAL" && !approvedSet.has(n.id)
    );
    if (approvalNode) {
      const now = new Date().toISOString();
      steps.push({
        nodeId: approvalNode.id,
        capabilityId: approvalNode.capabilityId,
        label: approvalNode.label,
        status: "WAITING_APPROVAL",
        attempts: 0,
        durationMs: 0,
        startedAt: now,
        finishedAt: now,
        input: approvalNode.input,
        outputSummary: approvalNode.policyReason ?? "Awaiting HITL approval",
        verificationAssertion: "HITL approval required before sensitive mutation",
        verificationPassed: false,
        stateDiff: [],
      });
      return finalize("PAUSED_APPROVAL", {
        pendingApprovalNodeIds: [approvalNode.id],
      });
    }

    const layerBaseState = structuredClone(currentState);

    const layerResults = await Promise.all(
      layer.map(async (node) => {
        const cap = CAPABILITY_REGISTRY[node.capabilityId];
        if (!cap) {
          return { ok: false as const, node, error: "Unknown capability" };
        }

        const stepStart = Date.now();
        const startedAt = new Date().toISOString();
        await emit({
          type: "step_started",
          nodeId: node.id,
          capabilityId: node.capabilityId,
          label: node.label,
        });
        if (opts.stepDelayMs && opts.stepDelayMs > 0) {
          await sleep(opts.stepDelayMs);
        }

        const parsedInput = cap.inputSchema.safeParse(node.input);
        if (!parsedInput.success) {
          const failedRecord: StepExecutionRecord = {
            nodeId: node.id,
            capabilityId: node.capabilityId,
            label: node.label,
            status: "FAILED",
            attempts: 1,
            durationMs: Date.now() - stepStart,
            startedAt,
            finishedAt: new Date().toISOString(),
            input: node.input,
            outputSummary: "Schema validation failed",
            verificationAssertion: "Input Zod schema valid",
            verificationPassed: false,
            stateDiff: [],
            errorMessage: parsedInput.error.message,
          };
          return { ok: false as const, node, record: failedRecord };
        }

        if (cap.precondition) {
          const pre = cap.precondition(layerBaseState, parsedInput.data);
          if (!pre.ok) {
            const failedRecord: StepExecutionRecord = {
              nodeId: node.id,
              capabilityId: node.capabilityId,
              label: node.label,
              status: "FAILED",
              attempts: 1,
              durationMs: Date.now() - stepStart,
              startedAt,
              finishedAt: new Date().toISOString(),
              input: node.input,
              outputSummary: pre.reason ?? "Precondition failed",
              verificationAssertion: "Capability precondition satisfied",
              verificationPassed: false,
              stateDiff: [],
              errorMessage: pre.reason,
            };
            return { ok: false as const, node, record: failedRecord };
          }
        }

        const maxAttempts = cap.supportsRetry ? 2 : 1;
        let attempt = 0;
        let executed = false;
        let usedFallbackId: string | undefined;
        let lastError: Error | null = null;
        let nodeNextState = structuredClone(layerBaseState);
        let outputData: unknown = null;
        let verifyResult = { ok: false, assertion: "" };
        let rollbackSnapshot: unknown = undefined;

        while (attempt < maxAttempts && !executed) {
          attempt += 1;
          try {
            const ctx: CapabilityContext = {
              ...activeContextBuilders,
              role: opts.role,
              actorName: opts.actorName,
              chaos,
              attempt,
            };
            const execRes = await cap.execute(
              structuredClone(layerBaseState),
              parsedInput.data,
              ctx
            );
            verifyResult = cap.verify(
              layerBaseState,
              execRes.nextState,
              parsedInput.data,
              execRes.output
            );

            if (!verifyResult.ok) {
              throw new Error(
                `Post-condition verification failed: ${verifyResult.assertion}`
              );
            }

            nodeNextState = execRes.nextState;
            outputData = execRes.output;
            rollbackSnapshot = execRes.rollbackSnapshot;
            if (attempt > 1) {
              recoveryEvents.push(
                `Recovered "${node.label}" on retry attempt ${attempt} after transient fault.`
              );
            }
            executed = true;
          } catch (err) {
            lastError = err instanceof Error ? err : new Error(String(err));
            if (attempt < maxAttempts) {
              recoveryEvents.push(
                `Transient failure on "${node.label}" (attempt ${attempt}): ${lastError.message}. Retrying with backoff...`
              );
              await emit({
                type: "step_retrying",
                nodeId: node.id,
                attempt,
                reason: lastError.message,
              });
              await sleep(opts.stepDelayMs ? Math.max(220, opts.stepDelayMs) : 60);
            }
          }
        }

        if (!executed && cap.fallbackCapabilityId) {
          const fallbackCap = CAPABILITY_REGISTRY[cap.fallbackCapabilityId];
          if (fallbackCap) {
            try {
              recoveryEvents.push(
                `Primary capability "${cap.id}" failed (${lastError?.message}). Rerouting to fallback "${fallbackCap.id}".`
              );
              await emit({
                type: "step_fallback",
                nodeId: node.id,
                fallbackCapabilityId: fallbackCap.id,
                reason: lastError?.message ?? "Primary capability failed",
              });
              const ctx: CapabilityContext = {
                ...activeContextBuilders,
                role: opts.role,
                actorName: opts.actorName,
                chaos: { fault: "none" },
                attempt: 1,
              };
              const fbRes = await fallbackCap.execute(
                structuredClone(layerBaseState),
                parsedInput.data,
                ctx
              );
              verifyResult = fallbackCap.verify(
                layerBaseState,
                fbRes.nextState,
                parsedInput.data,
                fbRes.output
              );
              if (verifyResult.ok) {
                nodeNextState = fbRes.nextState;
                outputData = fbRes.output;
                usedFallbackId = fallbackCap.id;
                executed = true;
              }
            } catch (fbErr) {
              lastError =
                fbErr instanceof Error ? fbErr : new Error(String(fbErr));
            }
          }
        }

        if (!executed) {
          const failedRecord: StepExecutionRecord = {
            nodeId: node.id,
            capabilityId: node.capabilityId,
            label: node.label,
            status: "FAILED",
            attempts: attempt,
            durationMs: Math.max(1, Date.now() - stepStart),
            startedAt,
            finishedAt: new Date().toISOString(),
            input: node.input,
            outputSummary: lastError?.message ?? "Execution failed",
            verificationAssertion: verifyResult.assertion || "Post-condition check",
            verificationPassed: false,
            stateDiff: [],
            errorMessage: lastError?.message,
          };
          return { ok: false as const, node, record: failedRecord };
        }

        const stepDiff = jsonPatchCompare(layerBaseState, nodeNextState);
        const stepRecord: StepExecutionRecord = {
          nodeId: node.id,
          capabilityId: node.capabilityId,
          label: node.label,
          status: usedFallbackId || attempt > 1 ? "RECOVERED" : "COMPLETED",
          attempts: attempt,
          durationMs: Math.max(1, Date.now() - stepStart),
          startedAt,
          finishedAt: new Date().toISOString(),
          input: node.input,
          outputSummary: JSON.stringify(outputData),
          verificationAssertion: verifyResult.assertion,
          verificationPassed: true,
          stateDiff: stepDiff,
          fallbackUsed: usedFallbackId,
        };

        return {
          ok: true as const,
          node,
          record: stepRecord,
          nextState: nodeNextState,
          rollbackSnapshot,
        };
      })
    );

    // Merge successful layer outputs or trigger rollback on any failure
    for (const lr of layerResults) {
      if (!lr.ok) {
        if (lr.record) steps.push(lr.record);
        if (rollbackStack.length > 0) {
          for (let i = rollbackStack.length - 1; i >= 0; i--) {
            const entry = rollbackStack[i];
            const prevCap = CAPABILITY_REGISTRY[entry.node.capabilityId];
            if (prevCap?.compensate) {
              currentState = await prevCap.compensate(currentState, entry.snapshot, {
                ...activeContextBuilders,
                role: opts.role,
                actorName: opts.actorName,
                chaos: { fault: "none" },
                attempt: 1,
              });
              recoveryEvents.push(
                `Rolled back "${entry.node.label}" via compensating handler.`
              );
            }
          }
          return finalize("FAILED_ROLLED_BACK");
        }
        return finalize("FAILED");
      }

      if (layer.length === 1) {
        currentState = lr.nextState;
      } else {
        currentState = mergeDomainState(currentState, lr.nextState, lr.node.domain);
      }

      if (lr.rollbackSnapshot !== undefined) {
        rollbackStack.push({ node: lr.node, snapshot: lr.rollbackSnapshot });
      }
      steps.push(lr.record);
      await emit({
        type: "step_completed",
        step: lr.record,
        state: structuredClone(currentState),
      });
    }
  }

  return finalize("COMPLETED");
}
