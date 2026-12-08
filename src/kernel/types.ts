import { z } from "zod";
import type { Operation as JsonPatchOperation } from "fast-json-patch";

export type RoleId =
  | "viewer"
  | "support_analyst"
  | "finance_operator"
  | "enterprise_admin";

export type Permission =
  | "catalog:read"
  | "catalog:compare"
  | "payments:read"
  | "payments:diagnose"
  | "payments:retry"
  | "payments:refund"
  | "reports:read"
  | "reports:generate"
  | "reports:export"
  | "audit:read"
  | "audit:export";

export type RiskTier = "READ" | "MUTATE_SAFE" | "MUTATE_SENSITIVE";

export type WorkspaceTab = "catalog" | "payments" | "reports" | "audit";

export type ChaosFaultType =
  | "none"
  | "gateway_timeout"
  | "primary_trace_unavailable"
  | "verification_mismatch"
  | "downstream_mutation_failure";

export interface ChaosConfig {
  fault: ChaosFaultType;
  targetCapabilityId?: string;
}

export interface ProductRecord {
  id: string;
  sku: string;
  name: string;
  vendor: string;
  category: string;
  monthlyPriceUsd: number;
  slaPercent: number;
  egressPerGbUsd: number;
  maxThroughputGbps: number;
  compliance: string[];
  regionCount: number;
  summary: string;
}

export interface GatewayHop {
  step: number;
  service: string;
  status: "OK" | "WARN" | "FAILED";
  latencyMs: number;
  code: string;
  detail: string;
  timestamp: string;
}

export interface PaymentRecord {
  id: string;
  invoiceId: string;
  customerName: string;
  amountUsd: number;
  currency: string;
  status: "SUCCEEDED" | "FAILED" | "RECOVERED" | "REFUNDED";
  paymentMethod: string;
  failureCode: string | null;
  failureCategory: string | null;
  failureReason: string | null;
  recoverable: boolean;
  createdAt: string;
  gatewayTrace: GatewayHop[];
  webhookArchiveNotes: string;
}

export interface GeneratedReport {
  id: string;
  title: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  totalRevenueUsd: number;
  failedVolumeUsd: number;
  recoveredVolumeUsd: number;
  totalTransactions: number;
  failedTransactions: number;
  failureRatePercent: number;
  topFailureReasons: Array<{ reason: string; count: number; volumeUsd: number }>;
  createdAt: string;
  createdByRole: RoleId;
}

export interface AppRuntimeState {
  activeTab: WorkspaceTab;
  catalog: {
    searchQuery: string;
    categoryFilter: string;
    maxPriceUsd: number | null;
    sortBy: "price" | "sla" | "egress";
    selectedCompareIds: string[];
    products: ProductRecord[];
    comparisonMatrixVisible: boolean;
  };
  payments: {
    statusFilter: "ALL" | "FAILED" | "SUCCEEDED" | "RECOVERED" | "REFUNDED";
    searchQuery: string;
    selectedPaymentId: string | null;
    diagnosticsLoadedForId: string | null;
    diagnosticSource: "primary_gateway" | "webhook_archive" | null;
    records: PaymentRecord[];
  };
  reports: {
    period: "last_month" | "current_month" | "last_quarter";
    activeReport: GeneratedReport | null;
    lastExportedFormat: "csv" | "json" | null;
    lastExportedAt: string | null;
    exportedPayload: string | null;
    history: GeneratedReport[];
  };
}

export interface CapabilityContext {
  role: RoleId;
  actorName: string;
  chaos: ChaosConfig;
  attempt: number;
  readProducts: () => ProductRecord[];
  readPayments: () => PaymentRecord[];
  updatePaymentStatus: (
    paymentId: string,
    nextStatus: PaymentRecord["status"],
    extraHop?: GatewayHop
  ) => PaymentRecord | null;
  saveReport: (report: GeneratedReport) => void;
  listReports: () => GeneratedReport[];
}

export interface CapabilityDefinition<TInput = Record<string, unknown>, TOutput = unknown> {
  id: string;
  label: string;
  domain: WorkspaceTab;
  description: string;
  inputSchema: z.ZodType<TInput>;
  requiredPermission: Permission;
  riskTier: RiskTier;
  manualClicksEquivalent: number;
  estimatedLatencyMs: number;
  producesStateKeys: string[];
  requiresStateKeys: string[];
  fallbackCapabilityId?: string;
  supportsRetry?: boolean;
  precondition?: (state: AppRuntimeState, input: TInput) => { ok: boolean; reason?: string };
  execute: (
    state: AppRuntimeState,
    input: TInput,
    ctx: CapabilityContext
  ) => Promise<{
    nextState: AppRuntimeState;
    output: TOutput;
    rollbackSnapshot?: unknown;
  }>;
  verify: (
    before: AppRuntimeState,
    after: AppRuntimeState,
    input: TInput,
    output: TOutput
  ) => { ok: boolean; assertion: string };
  compensate?: (
    state: AppRuntimeState,
    rollbackSnapshot: unknown,
    ctx: CapabilityContext
  ) => Promise<AppRuntimeState>;
}

export type GoalIntentType =
  | "COMPARE_PRODUCTS"
  | "DIAGNOSE_PAYMENT"
  | "RECOVER_PAYMENT"
  | "GENERATE_REPORT"
  | "COMPOUND_RECOVER_AND_REPORT"
  | "COMPOUND_COMPARE_AND_REPORT"
  | "AUDIT_REVIEW"
  | "UNKNOWN";

export interface CapabilityMetadata {
  id: string;
  label: string;
  domain: WorkspaceTab;
  description: string;
  requiredPermission: Permission;
  riskTier: RiskTier;
  manualClicksEquivalent: number;
  estimatedLatencyMs: number;
  fallbackCapabilityId?: string;
  supportsRetry: boolean;
  supportsRollback: boolean;
}

export type ExecutionStreamEvent =
  | { type: "dag_planned"; dag: WorkflowDAG }
  | { type: "step_started"; nodeId: string; capabilityId: string; label: string }
  | { type: "step_retrying"; nodeId: string; attempt: number; reason: string }
  | { type: "step_fallback"; nodeId: string; fallbackCapabilityId: string; reason: string }
  | { type: "step_completed"; step: StepExecutionRecord; state: AppRuntimeState }
  | {
      type: "workflow_finished";
      result: ExecutionResult;
      auditLogs?: AuditLogEntry[];
      chainVerification?: { valid: boolean; totalEntries: number; brokenAtId?: string };
    };

export interface ClarificationField {
  key: string;
  label: string;
  type: "select" | "text" | "number";
  options?: Array<{ value: string; label: string; meta?: string }>;
  required: boolean;
  placeholder?: string;
}

export interface GoalSpec {
  rawIntent: string;
  intentType: GoalIntentType;
  confidence: number;
  interpreterSource: "llm" | "deterministic_compiler";
  summary: string;
  parameters: Record<string, unknown>;
  ambiguities: ClarificationField[];
}

export type NodePolicyStatus = "ALLOWED" | "REQUIRES_APPROVAL" | "DENIED";

export type NodeExecutionStatus =
  | "PENDING"
  | "BLOCKED_POLICY"
  | "WAITING_APPROVAL"
  | "NEEDS_CLARIFICATION"
  | "RUNNING"
  | "RETRYING"
  | "VERIFYING"
  | "RECOVERED"
  | "ROLLED_BACK"
  | "FAILED"
  | "COMPLETED";

export interface WorkflowNode {
  id: string;
  capabilityId: string;
  label: string;
  domain: WorkspaceTab;
  input: Record<string, unknown>;
  dependsOn: string[];
  requiredPermission: Permission;
  riskTier: RiskTier;
  policyStatus: NodePolicyStatus;
  policyReason?: string;
  manualClicksEquivalent: number;
}

export interface PrunedStepInfo {
  capabilityId: string;
  reason: string;
}

export interface WorkflowDAG {
  dagId: string;
  goal: GoalSpec;
  nodes: WorkflowNode[];
  prunedSteps?: PrunedStepInfo[];
  manualClicksBaseline: number;
  intentStepsCount: number;
  clicksSaved: number;
  efficiencyGainPercent: number;
  preflightPassed: boolean;
  blockedReasons: string[];
  requiresApprovalNodeIds: string[];
}

export interface StepExecutionRecord {
  nodeId: string;
  capabilityId: string;
  label: string;
  status: NodeExecutionStatus;
  attempts: number;
  durationMs: number;
  startedAt: string;
  finishedAt: string;
  input: Record<string, unknown>;
  outputSummary: string;
  verificationAssertion: string;
  verificationPassed: boolean;
  stateDiff: JsonPatchOperation[];
  fallbackUsed?: string;
  errorMessage?: string;
}

export interface ExecutionResult {
  traceId: string;
  dagId: string;
  dryRun?: boolean;
  status:
    | "COMPLETED"
    | "PAUSED_APPROVAL"
    | "PAUSED_CLARIFICATION"
    | "BLOCKED_PERMISSION"
    | "FAILED_ROLLED_BACK"
    | "FAILED";
  role: RoleId;
  actorName: string;
  rawIntent: string;
  dag: WorkflowDAG;
  steps: StepExecutionRecord[];
  finalState: AppRuntimeState;
  totalDiff: JsonPatchOperation[];
  pendingApprovalNodeIds: string[];
  clarificationPrompt?: {
    message: string;
    fields: ClarificationField[];
  };
  recoveryEvents: string[];
  auditEntryId?: string;
  auditHash?: string;
  totalDurationMs: number;
}

export interface AuditLogEntry {
  id: string;
  traceId: string;
  timestamp: string;
  actorName: string;
  role: RoleId;
  rawIntent: string;
  intentType: GoalIntentType;
  status: ExecutionResult["status"];
  dagJson: string;
  stepsJson: string;
  stateDiffJson: string;
  policySummary: string;
  clicksSaved: number;
  durationMs: number;
  prevHash: string;
  entryHash: string;
}
