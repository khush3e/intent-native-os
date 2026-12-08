import type {
  NodePolicyStatus,
  Permission,
  RiskTier,
  RoleId,
  WorkflowNode,
} from "./types";

export interface RoleDefinition {
  id: RoleId;
  label: string;
  description: string;
  permissions: Permission[];
  requiresApprovalFor: RiskTier[];
}

export const ROLE_DEFINITIONS: Record<RoleId, RoleDefinition> = {
  viewer: {
    id: "viewer",
    label: "Viewer (Read-Only)",
    description: "Can browse catalog comparisons and read reports/audit logs. Cannot inspect PII payment traces or trigger mutations.",
    permissions: ["catalog:read", "catalog:compare", "reports:read", "audit:read"],
    requiresApprovalFor: ["MUTATE_SAFE", "MUTATE_SENSITIVE"],
  },
  support_analyst: {
    id: "support_analyst",
    label: "Support Analyst",
    description: "Can diagnose failed payments and generate/export reports. Cannot execute financial retries or refunds.",
    permissions: [
      "catalog:read",
      "catalog:compare",
      "payments:read",
      "payments:diagnose",
      "reports:read",
      "reports:generate",
      "reports:export",
      "audit:read",
    ],
    requiresApprovalFor: ["MUTATE_SENSITIVE"],
  },
  finance_operator: {
    id: "finance_operator",
    label: "Finance Operator",
    description: "Full operational access including payment retry and refund execution (sensitive mutations require HITL approval).",
    permissions: [
      "catalog:read",
      "catalog:compare",
      "payments:read",
      "payments:diagnose",
      "payments:retry",
      "payments:refund",
      "reports:read",
      "reports:generate",
      "reports:export",
      "audit:read",
      "audit:export",
    ],
    requiresApprovalFor: ["MUTATE_SENSITIVE"],
  },
  enterprise_admin: {
    id: "enterprise_admin",
    label: "Enterprise Admin",
    description: "Unrestricted execution authority across all capabilities, approvals still logged with full cryptographic audit.",
    permissions: [
      "catalog:read",
      "catalog:compare",
      "payments:read",
      "payments:diagnose",
      "payments:retry",
      "payments:refund",
      "reports:read",
      "reports:generate",
      "reports:export",
      "audit:read",
      "audit:export",
    ],
    requiresApprovalFor: [],
  },
};

export function hasPermission(roleId: RoleId, permission: Permission): boolean {
  const role = ROLE_DEFINITIONS[roleId];
  return role.permissions.includes(permission);
}

export const FINANCE_AUTO_APPROVE_THRESHOLD_USD = 5000;

export interface PolicyEvaluationContext {
  amountUsd?: number;
  abacThresholdUsd?: number;
}

export function evaluateNodePolicy(
  roleId: RoleId,
  requiredPermission: Permission,
  riskTier: RiskTier,
  approvedNodeIds: Set<string>,
  nodeId: string,
  abacContext?: PolicyEvaluationContext
): { status: NodePolicyStatus; reason?: string } {
  const role = ROLE_DEFINITIONS[roleId];
  const threshold =
    abacContext?.abacThresholdUsd ?? FINANCE_AUTO_APPROVE_THRESHOLD_USD;

  if (!role.permissions.includes(requiredPermission)) {
    return {
      status: "DENIED",
      reason: `Role "${role.label}" lacks permission "${requiredPermission}".`,
    };
  }

  if (
    role.requiresApprovalFor.includes(riskTier) &&
    !approvedNodeIds.has(nodeId)
  ) {
    if (
      roleId === "finance_operator" &&
      abacContext?.amountUsd !== undefined &&
      abacContext.amountUsd < threshold
    ) {
      return {
        status: "ALLOWED",
        reason: `ABAC Auto-Approved: $${abacContext.amountUsd.toLocaleString()} < $${threshold.toLocaleString()} threshold.`,
      };
    }

    const amountNote =
      abacContext?.amountUsd !== undefined
        ? ` (Amount $${abacContext.amountUsd.toLocaleString()} ≥ $${threshold.toLocaleString()} ABAC threshold)`
        : "";

    return {
      status: "REQUIRES_APPROVAL",
      reason: `Action tier "${riskTier}" requires explicit Human-in-the-Loop approval for "${role.label}"${amountNote}.`,
    };
  }

  return { status: "ALLOWED" };
}

export function validateWorkflowPermissions(
  nodes: WorkflowNode[],
  roleId: RoleId,
  approvedNodeIds: Set<string> = new Set(),
  resolveAbacContext?: (node: WorkflowNode) => PolicyEvaluationContext | undefined
): {
  nodes: WorkflowNode[];
  preflightPassed: boolean;
  blockedReasons: string[];
  requiresApprovalNodeIds: string[];
} {
  const blockedReasons: string[] = [];
  const requiresApprovalNodeIds: string[] = [];

  const evaluated = nodes.map((node) => {
    const decision = evaluateNodePolicy(
      roleId,
      node.requiredPermission,
      node.riskTier,
      approvedNodeIds,
      node.id,
      resolveAbacContext?.(node)
    );
    if (decision.status === "DENIED" && decision.reason) {
      blockedReasons.push(`${node.label}: ${decision.reason}`);
    }
    if (decision.status === "REQUIRES_APPROVAL") {
      requiresApprovalNodeIds.push(node.id);
    }
    return {
      ...node,
      policyStatus: decision.status,
      policyReason: decision.reason,
    };
  });

  return {
    nodes: evaluated,
    preflightPassed: blockedReasons.length === 0,
    blockedReasons,
    requiresApprovalNodeIds,
  };
}
