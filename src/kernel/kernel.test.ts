import { describe, expect, it } from "vitest";
import { createInitialRuntimeState } from "./capabilities/registry";
import { listAuditLogs, toggleTamperAuditEntry, verifyAuditChain } from "./db/audit";
import {
  listPayments,
  listProducts,
  listReportsFromDb,
  saveReportInDb,
  updatePaymentInDb,
} from "./db/client";
import { executeWorkflowDAG } from "./executor/runtime";
import { interpretIntent } from "./intent/interpreter";
import { buildShortestWorkflowDAG } from "./planner/dag-planner";

function buildContextBuilders() {
  return {
    readProducts: listProducts,
    readPayments: listPayments,
    updatePaymentStatus: updatePaymentInDb,
    saveReport: saveReportInDb,
    listReports: listReportsFromDb,
  };
}

describe("WebIntentOS Kernel", () => {
  it("plans and executes product comparison workflow with state verification", async () => {
    const initialState = createInitialRuntimeState(
      listProducts(),
      listPayments(),
      listReportsFromDb()
    );
    const goal = await interpretIntent(
      "Compare top 3 cloud storage plans under $500 by SLA",
      { payments: listPayments() }
    );
    expect(goal.intentType).toBe("COMPARE_PRODUCTS");
    expect(goal.ambiguities).toHaveLength(0);

    const dag = buildShortestWorkflowDAG(goal, initialState, "viewer");
    expect(dag.preflightPassed).toBe(true);
    expect(dag.clicksSaved).toBeGreaterThan(0);

    const res = await executeWorkflowDAG({
      dag,
      initialState,
      role: "viewer",
      actorName: "Test Viewer",
      contextBuilders: buildContextBuilders(),
    });

    expect(res.status).toBe("COMPLETED");
    expect(res.finalState.activeTab).toBe("catalog");
    expect(res.finalState.catalog.comparisonMatrixVisible).toBe(true);
    expect(res.finalState.catalog.selectedCompareIds).toHaveLength(3);
    expect(res.totalDiff.length).toBeGreaterThan(0);
  });

  it("blocks unauthorized payment diagnosis for viewer role (RBAC pre-flight)", async () => {
    const initialState = createInitialRuntimeState(
      listProducts(),
      listPayments(),
      listReportsFromDb()
    );
    const goal = await interpretIntent("Find why payment PAY-9042 failed", {
      payments: listPayments(),
    });
    const dag = buildShortestWorkflowDAG(goal, initialState, "viewer");
    expect(dag.preflightPassed).toBe(false);
    expect(dag.blockedReasons.length).toBeGreaterThan(0);

    const res = await executeWorkflowDAG({
      dag,
      initialState,
      role: "viewer",
      actorName: "Test Viewer",
      contextBuilders: buildContextBuilders(),
    });
    expect(res.status).toBe("BLOCKED_PERMISSION");
  });

  it("pauses for HITL approval on sensitive payment retry >= $5,000 (PAY-9042) for finance_operator, then executes on approval", async () => {
    const initialState = createInitialRuntimeState(
      listProducts(),
      listPayments(),
      listReportsFromDb()
    );
    const goal = await interpretIntent("Find why payment PAY-9042 failed and retry it", {
      payments: listPayments(),
    });
    expect(goal.intentType).toBe("RECOVER_PAYMENT");

    const dag = buildShortestWorkflowDAG(goal, initialState, "finance_operator");
    expect(dag.preflightPassed).toBe(true);
    expect(dag.requiresApprovalNodeIds).toContain("step_recover_payment");

    const paused = await executeWorkflowDAG({
      dag,
      initialState,
      role: "finance_operator",
      actorName: "Ops User",
      contextBuilders: buildContextBuilders(),
    });
    expect(paused.status).toBe("PAUSED_APPROVAL");
    expect(paused.finalState.payments.diagnosticsLoadedForId).toBe("PAY-9042");

    const approvedDag = buildShortestWorkflowDAG(
      goal,
      paused.finalState,
      "finance_operator",
      new Set(["step_recover_payment"])
    );
    const completed = await executeWorkflowDAG({
      dag: approvedDag,
      initialState: paused.finalState,
      role: "finance_operator",
      actorName: "Ops User",
      approvedNodeIds: new Set(["step_recover_payment"]),
      contextBuilders: buildContextBuilders(),
    });
    expect(completed.status).toBe("COMPLETED");
    const pay = completed.finalState.payments.records.find((p) => p.id === "PAY-9042");
    expect(pay?.status).toBe("RECOVERED");

    // Restore PAY-9042 back to FAILED so repeated tests/demos stay deterministic
    updatePaymentInDb("PAY-9042", "FAILED");
  });

  it("auto-approves sensitive retry < $5,000 (PAY-9043 at $4,200) via ABAC and executes cross-domain compound workflow with streaming events", async () => {
    const initialState = createInitialRuntimeState(
      listProducts(),
      listPayments(),
      listReportsFromDb()
    );
    const goal = await interpretIntent(
      "Diagnose PAY-9043, retry it, and regenerate last month's report as CSV",
      { payments: listPayments() }
    );
    expect(goal.intentType).toBe("COMPOUND_RECOVER_AND_REPORT");

    const dag = buildShortestWorkflowDAG(goal, initialState, "finance_operator");
    expect(dag.preflightPassed).toBe(true);
    expect(dag.requiresApprovalNodeIds).toHaveLength(0);
    expect(dag.nodes).toHaveLength(4);

    const emittedEvents: string[] = [];
    const res = await executeWorkflowDAG({
      dag,
      initialState,
      role: "finance_operator",
      actorName: "Ops User",
      onEvent: (ev) => {
        emittedEvents.push(ev.type);
      },
      contextBuilders: buildContextBuilders(),
    });

    expect(res.status).toBe("COMPLETED");
    expect(res.finalState.reports.exportedPayload).toContain("report_id,period");
    expect(emittedEvents).toContain("dag_planned");
    expect(emittedEvents).toContain("step_started");
    expect(emittedEvents).toContain("step_completed");

    updatePaymentInDb("PAY-9043", "FAILED");
  });

  it("detects audit ledger tampering and restores valid SHA-256 chain", () => {
    const before = verifyAuditChain();
    expect(before.valid).toBe(true);
    expect(before.totalEntries).toBeGreaterThan(0);

    const latestId = listAuditLogs(1)[0].id;
    const tampered = toggleTamperAuditEntry(latestId);
    expect(tampered.tampered).toBe(true);
    expect(tampered.verification.valid).toBe(false);
    expect(tampered.verification.brokenAtId).toBe(latestId);

    const restored = toggleTamperAuditEntry(latestId);
    expect(restored.tampered).toBe(false);
    expect(restored.verification.valid).toBe(true);
  });

  it("handles ambiguous customer match with structured clarification", async () => {
    const initialState = createInitialRuntimeState(
      listProducts(),
      listPayments(),
      listReportsFromDb()
    );
    const goal = await interpretIntent("Find why Acme payment failed", {
      payments: listPayments(),
    });
    expect(goal.ambiguities.length).toBeGreaterThan(0);

    const dag = buildShortestWorkflowDAG(goal, initialState, "support_analyst");
    const paused = await executeWorkflowDAG({
      dag,
      initialState,
      role: "support_analyst",
      actorName: "Analyst",
      contextBuilders: buildContextBuilders(),
    });
    expect(paused.status).toBe("PAUSED_CLARIFICATION");
    expect(paused.clarificationPrompt?.fields[0]?.options?.length).toBeGreaterThanOrEqual(2);
  });

  it("recovers from primary trace outage via fallback webhook archive", async () => {
    const initialState = createInitialRuntimeState(
      listProducts(),
      listPayments(),
      listReportsFromDb()
    );
    const goal = await interpretIntent("Find why payment PAY-9042 failed", {
      payments: listPayments(),
    });
    const dag = buildShortestWorkflowDAG(goal, initialState, "support_analyst");

    const res = await executeWorkflowDAG({
      dag,
      initialState,
      role: "support_analyst",
      actorName: "Analyst",
      chaos: { fault: "primary_trace_unavailable" },
      contextBuilders: buildContextBuilders(),
    });

    expect(res.status).toBe("COMPLETED");
    expect(res.finalState.payments.diagnosticSource).toBe("webhook_archive");
    expect(res.recoveryEvents.some((e) => e.includes("inspectWebhookArchive"))).toBe(true);
  });

  it("generates last month report, exports CSV, and maintains valid SHA-256 audit chain", async () => {
    const initialState = createInitialRuntimeState(
      listProducts(),
      listPayments(),
      listReportsFromDb()
    );
    const goal = await interpretIntent(
      "Prepare this report using last month's data and export csv",
      { payments: listPayments() }
    );
    const dag = buildShortestWorkflowDAG(goal, initialState, "support_analyst");
    const res = await executeWorkflowDAG({
      dag,
      initialState,
      role: "support_analyst",
      actorName: "Analyst",
      chaos: { fault: "gateway_timeout" },
      contextBuilders: buildContextBuilders(),
    });

    expect(res.status).toBe("COMPLETED");
    expect(res.finalState.reports.activeReport).not.toBeNull();
    expect(res.finalState.reports.exportedPayload).toContain("report_id,period");
    expect(res.recoveryEvents.some((e) => e.includes("Retrying"))).toBe(true);

    const chain = verifyAuditChain();
    expect(chain.valid).toBe(true);
    expect(chain.totalEntries).toBeGreaterThan(0);
  });

  it("executes parallel fan-out DAG for compare + report compound intent", async () => {
    const initialState = createInitialRuntimeState(
      listProducts(),
      listPayments(),
      listReportsFromDb()
    );
    const goal = await interpretIntent(
      "Compare top 3 cloud storage plans under $500 and prepare last month's CSV report",
      { payments: listPayments() }
    );
    expect(goal.intentType).toBe("COMPOUND_COMPARE_AND_REPORT");

    const dag = buildShortestWorkflowDAG(goal, initialState, "support_analyst");
    expect(dag.nodes).toHaveLength(4);

    const res = await executeWorkflowDAG({
      dag,
      initialState,
      role: "support_analyst",
      actorName: "Analyst",
      contextBuilders: buildContextBuilders(),
    });

    expect(res.status).toBe("COMPLETED");
    expect(res.finalState.catalog.comparisonMatrixVisible).toBe(true);
    expect(res.finalState.catalog.selectedCompareIds).toHaveLength(3);
    expect(res.finalState.reports.exportedPayload).toContain("report_id,period");
  });

  it("supports shadow dry-run mode without mutating SQLite or audit ledger, and respects custom ABAC threshold", async () => {
    const initialState = createInitialRuntimeState(
      listProducts(),
      listPayments(),
      listReportsFromDb()
    );
    const beforeAuditCount = listAuditLogs(100).length;

    // 1. Custom ABAC threshold ($1,000) forces PAY-9043 ($4,200) to require HITL approval
    const goal = await interpretIntent("Find why payment PAY-9043 failed and retry it", {
      payments: listPayments(),
    });
    const strictDag = buildShortestWorkflowDAG(
      goal,
      initialState,
      "finance_operator",
      new Set(),
      1000
    );
    expect(strictDag.requiresApprovalNodeIds).toContain("step_recover_payment");

    // 2. Dry-Run with default $5,000 threshold simulates full mutation in memory without DB write
    const autoDag = buildShortestWorkflowDAG(
      goal,
      initialState,
      "finance_operator",
      new Set(),
      5000
    );
    const dryRes = await executeWorkflowDAG({
      dag: autoDag,
      initialState,
      role: "finance_operator",
      actorName: "Ops User",
      dryRun: true,
      contextBuilders: buildContextBuilders(),
    });

    expect(dryRes.dryRun).toBe(true);
    expect(dryRes.status).toBe("COMPLETED");
    expect(dryRes.totalDiff.length).toBeGreaterThan(0);

    // Real SQLite record & audit log count remain untouched
    const dbPay = listPayments().find((p) => p.id === "PAY-9043");
    expect(dbPay?.status).toBe("FAILED");
    expect(listAuditLogs(100).length).toBe(beforeAuditCount);
  });

  it("resolves contextual follow-up pronouns and prunes already-satisfied DAG steps", async () => {
    const initialState = createInitialRuntimeState(
      listProducts(),
      listPayments(),
      listReportsFromDb()
    );
    const diagGoal = await interpretIntent("Find why payment PAY-9043 failed", {
      payments: listPayments(),
      currentState: initialState,
    });
    const diagDag = buildShortestWorkflowDAG(diagGoal, initialState, "finance_operator");
    const diagRes = await executeWorkflowDAG({
      dag: diagDag,
      initialState,
      role: "finance_operator",
      actorName: "Ops User",
      contextBuilders: buildContextBuilders(),
    });
    expect(diagRes.finalState.payments.diagnosticsLoadedForId).toBe("PAY-9043");

    // Follow-up: "Now retry it" resolves PAY-9043 from state and prunes inspectFailure
    const retryGoal = await interpretIntent("Now retry it", {
      payments: listPayments(),
      currentState: diagRes.finalState,
    });
    expect(retryGoal.intentType).toBe("RECOVER_PAYMENT");
    expect(retryGoal.parameters.paymentId).toBe("PAY-9043");

    const retryDag = buildShortestWorkflowDAG(
      retryGoal,
      diagRes.finalState,
      "finance_operator"
    );
    expect(retryDag.nodes).toHaveLength(1);
    expect(retryDag.prunedSteps?.some((p) => p.capabilityId === "payments.inspectFailure")).toBe(
      true
    );
  });

  it("executes compensating rollback when downstream export fails after payment retry", async () => {
    const initialState = createInitialRuntimeState(
      listProducts(),
      listPayments(),
      listReportsFromDb()
    );
    const goal = await interpretIntent(
      "Diagnose PAY-9043, retry it, and regenerate last month's report as CSV",
      { payments: listPayments(), currentState: initialState }
    );
    const dag = buildShortestWorkflowDAG(goal, initialState, "finance_operator");

    const res = await executeWorkflowDAG({
      dag,
      initialState,
      role: "finance_operator",
      actorName: "Ops User",
      chaos: { fault: "downstream_mutation_failure" },
      contextBuilders: buildContextBuilders(),
    });

    expect(res.status).toBe("FAILED_ROLLED_BACK");
    expect(res.recoveryEvents.some((e) => e.includes("Rolled back"))).toBe(true);
    const dbPay = listPayments().find((p) => p.id === "PAY-9043");
    expect(dbPay?.status).toBe("FAILED");
  });
});
