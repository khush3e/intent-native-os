import crypto from "node:crypto";
import { CAPABILITY_REGISTRY } from "../capabilities/registry";
import { validateWorkflowPermissions } from "../rbac";
import type {
  AppRuntimeState,
  GoalSpec,
  PrunedStepInfo,
  RoleId,
  WorkflowDAG,
  WorkflowNode,
} from "../types";

/**
 * Synthesizes the shortest valid interaction DAG from current application state
 * to the target GoalSpec, skipping manual menu-navigation hops when a domain
 * capability already transitions workspace state directly.
 */
export function buildShortestWorkflowDAG(
  goal: GoalSpec,
  currentState: AppRuntimeState,
  roleId: RoleId,
  approvedNodeIds: Set<string> = new Set(),
  abacThresholdUsd?: number
): WorkflowDAG {
  const rawNodes: Omit<WorkflowNode, "policyStatus" | "policyReason">[] = [];
  const prunedSteps: PrunedStepInfo[] = [];
  const p = goal.parameters;

  const pushNode = (
    id: string,
    capabilityId: string,
    input: Record<string, unknown>,
    dependsOn: string[] = []
  ) => {
    const cap = CAPABILITY_REGISTRY[capabilityId];
    if (!cap) {
      throw new Error(`Unknown capability "${capabilityId}" in planner.`);
    }
    rawNodes.push({
      id,
      capabilityId: cap.id,
      label: cap.label,
      domain: cap.domain,
      input,
      dependsOn,
      requiredPermission: cap.requiredPermission,
      riskTier: cap.riskTier,
      manualClicksEquivalent: cap.manualClicksEquivalent,
    });
  };

  switch (goal.intentType) {
    case "COMPARE_PRODUCTS": {
      pushNode("step_query_catalog", "catalog.queryProducts", {
        category: typeof p.category === "string" ? p.category : "All",
        maxPriceUsd: typeof p.maxPriceUsd === "number" ? p.maxPriceUsd : null,
        sortBy: p.sortBy === "sla" || p.sortBy === "egress" ? p.sortBy : "price",
      });
      pushNode(
        "step_compare_matrix",
        "catalog.compareProducts",
        {
          count: typeof p.count === "number" ? p.count : 3,
        },
        ["step_query_catalog"]
      );
      break;
    }

    case "DIAGNOSE_PAYMENT": {
      const paymentId = typeof p.paymentId === "string" ? p.paymentId : "PAY-9042";
      // Shortest path: if already filtered on payments tab, skip redundant queryPayments
      if (currentState.activeTab !== "payments") {
        pushNode("step_filter_payments", "payments.queryPayments", {
          status: "FAILED",
        });
        pushNode(
          "step_inspect_failure",
          "payments.inspectFailure",
          { paymentId },
          ["step_filter_payments"]
        );
      } else {
        prunedSteps.push({
          capabilityId: "payments.queryPayments",
          reason: "Payments workspace already active; skipped redundant navigation/filter.",
        });
        pushNode("step_inspect_failure", "payments.inspectFailure", { paymentId });
      }
      break;
    }

    case "RECOVER_PAYMENT": {
      const paymentId = typeof p.paymentId === "string" ? p.paymentId : "PAY-9042";
      const recoveryAction = p.recoveryAction === "refund" ? "refund" : "retry";
      const alreadyDiagnosed =
        currentState.payments.diagnosticsLoadedForId?.toLowerCase() ===
        paymentId.toLowerCase();

      if (alreadyDiagnosed) {
        prunedSteps.push({
          capabilityId: "payments.inspectFailure",
          reason: `Gateway trace already loaded for ${paymentId}; jumped directly to recovery.`,
        });
        pushNode(
          "step_recover_payment",
          recoveryAction === "refund"
            ? "payments.issueCreditMemo"
            : "payments.retryPayment",
          {
            paymentId,
            reason:
              typeof p.reason === "string"
                ? p.reason
                : `IntentOS automated ${recoveryAction} after root-cause verification.`,
          }
        );
      } else {
        pushNode("step_inspect_failure", "payments.inspectFailure", { paymentId });
        pushNode(
          "step_recover_payment",
          recoveryAction === "refund"
            ? "payments.issueCreditMemo"
            : "payments.retryPayment",
          {
            paymentId,
            reason:
              typeof p.reason === "string"
                ? p.reason
                : `IntentOS automated ${recoveryAction} after root-cause verification.`,
          },
          ["step_inspect_failure"]
        );
      }
      break;
    }

    case "GENERATE_REPORT": {
      const period =
        p.period === "current_month" || p.period === "last_quarter"
          ? p.period
          : "last_month";
      const format = p.exportFormat === "json" ? "json" : "csv";
      const exportOnly = Boolean(p.exportOnly) && Boolean(currentState.reports.activeReport);

      if (exportOnly) {
        prunedSteps.push({
          capabilityId: "reports.aggregateMetrics",
          reason: "Active report already hydrated in state; skipped re-aggregation.",
        });
        pushNode("step_export_report", "reports.exportReport", { format });
      } else {
        pushNode("step_aggregate_metrics", "reports.aggregateMetrics", {
          period,
        });
        pushNode(
          "step_export_report",
          "reports.exportReport",
          { format },
          ["step_aggregate_metrics"]
        );
      }
      break;
    }

    case "COMPOUND_RECOVER_AND_REPORT": {
      const paymentId = typeof p.paymentId === "string" ? p.paymentId : "PAY-9042";
      const recoveryAction = p.recoveryAction === "refund" ? "refund" : "retry";
      const period =
        p.period === "current_month" || p.period === "last_quarter"
          ? p.period
          : "last_month";
      const format = p.exportFormat === "json" ? "json" : "csv";

      pushNode("step_inspect_failure", "payments.inspectFailure", { paymentId });
      pushNode(
        "step_recover_payment",
        recoveryAction === "refund"
          ? "payments.issueCreditMemo"
          : "payments.retryPayment",
        {
          paymentId,
          reason: `Cross-domain IntentOS ${recoveryAction} prior to financial close report.`,
        },
        ["step_inspect_failure"]
      );
      pushNode(
        "step_aggregate_metrics",
        "reports.aggregateMetrics",
        { period },
        ["step_recover_payment"]
      );
      pushNode(
        "step_export_report",
        "reports.exportReport",
        { format },
        ["step_aggregate_metrics"]
      );
      break;
    }

    case "COMPOUND_COMPARE_AND_REPORT": {
      const period =
        p.period === "current_month" || p.period === "last_quarter"
          ? p.period
          : "last_month";
      const format = p.exportFormat === "json" ? "json" : "csv";

      // Branch A: Catalog Comparison
      pushNode("step_query_catalog", "catalog.queryProducts", {
        category: typeof p.category === "string" ? p.category : "Cloud Storage",
        maxPriceUsd: typeof p.maxPriceUsd === "number" ? p.maxPriceUsd : null,
        sortBy: p.sortBy === "sla" || p.sortBy === "egress" ? p.sortBy : "price",
      });
      pushNode(
        "step_compare_matrix",
        "catalog.compareProducts",
        { count: typeof p.count === "number" ? p.count : 3 },
        ["step_query_catalog"]
      );

      // Branch B: Financial Report & Export (runs in parallel with Branch A)
      pushNode("step_aggregate_metrics", "reports.aggregateMetrics", { period });
      pushNode(
        "step_export_report",
        "reports.exportReport",
        { format },
        ["step_aggregate_metrics"]
      );
      break;
    }

    case "AUDIT_REVIEW": {
      pushNode("step_open_audit", "audit.openTrail", {});
      break;
    }

    case "UNKNOWN":
    default: {
      break;
    }
  }

  const seedNodes: WorkflowNode[] = rawNodes.map((n) => ({
    ...n,
    policyStatus: "ALLOWED",
  }));

  const policyEvaluation = validateWorkflowPermissions(
    seedNodes,
    roleId,
    approvedNodeIds,
    (node) => {
      if (
        node.capabilityId === "payments.retryPayment" ||
        node.capabilityId === "payments.issueCreditMemo"
      ) {
        const pid = typeof node.input.paymentId === "string" ? node.input.paymentId : "";
        const rec = currentState.payments.records.find(
          (r) => r.id.toLowerCase() === pid.toLowerCase()
        );
        if (rec) return { amountUsd: rec.amountUsd, abacThresholdUsd };
      }
      return { abacThresholdUsd };
    }
  );

  // Add +2 baseline manual navigation clicks (open sidebar menu + locate view)
  const manualClicksBaseline =
    policyEvaluation.nodes.reduce((sum, n) => sum + n.manualClicksEquivalent, 0) +
    (policyEvaluation.nodes.length > 0 ? 2 : 0);
  const intentStepsCount = policyEvaluation.nodes.length;
  const clicksSaved = Math.max(0, manualClicksBaseline - (intentStepsCount > 0 ? 1 : 0));
  const efficiencyGainPercent =
    manualClicksBaseline > 0
      ? Math.round((clicksSaved / manualClicksBaseline) * 100)
      : 0;

  return {
    dagId: `DAG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    goal,
    nodes: policyEvaluation.nodes,
    prunedSteps,
    manualClicksBaseline,
    intentStepsCount,
    clicksSaved,
    efficiencyGainPercent,
    preflightPassed: policyEvaluation.preflightPassed,
    blockedReasons: policyEvaluation.blockedReasons,
    requiresApprovalNodeIds: policyEvaluation.requiresApprovalNodeIds,
  };
}
