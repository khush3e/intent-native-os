import { z } from "zod";
import type {
  AppRuntimeState,
  CapabilityContext,
  CapabilityDefinition,
  CapabilityMetadata,
  GeneratedReport,
  ProductRecord,
} from "../types";

function cloneState(state: AppRuntimeState): AppRuntimeState {
  return structuredClone(state);
}

const navigateInput = z.object({
  tab: z.enum(["catalog", "payments", "reports", "audit"]),
});

const queryProductsInput = z.object({
  category: z.string().optional(),
  maxPriceUsd: z.number().positive().nullable().optional(),
  searchQuery: z.string().optional(),
  sortBy: z.enum(["price", "sla", "egress"]).optional(),
});

const compareProductsInput = z.object({
  count: z.number().int().min(2).max(4).default(3),
  productIds: z.array(z.string()).optional(),
});

const queryPaymentsInput = z.object({
  status: z
    .enum(["ALL", "FAILED", "SUCCEEDED", "RECOVERED", "REFUNDED"])
    .optional(),
  searchQuery: z.string().optional(),
});

const inspectFailureInput = z.object({
  paymentId: z.string().min(1),
});

const retryPaymentInput = z.object({
  paymentId: z.string().min(1),
  reason: z.string().optional(),
});

const issueCreditMemoInput = z.object({
  paymentId: z.string().min(1),
  reason: z.string().optional(),
});

const aggregateMetricsInput = z.object({
  period: z.enum(["last_month", "current_month", "last_quarter"]).default("last_month"),
  title: z.string().optional(),
});

const exportReportInput = z.object({
  format: z.enum(["csv", "json"]).default("csv"),
});

function filterAndSortProducts(
  products: ProductRecord[],
  input: z.infer<typeof queryProductsInput>
): ProductRecord[] {
  const cat = input.category?.trim().toLowerCase();
  const query = input.searchQuery?.trim().toLowerCase();
  const maxPrice = input.maxPriceUsd ?? null;
  const sortBy = input.sortBy ?? "price";

  const filtered = products.filter((p) => {
    if (cat && cat !== "all" && !p.category.toLowerCase().includes(cat)) {
      return false;
    }
    if (maxPrice !== null && p.monthlyPriceUsd > maxPrice) {
      return false;
    }
    if (
      query &&
      !`${p.name} ${p.vendor} ${p.category} ${p.summary} ${p.sku}`
        .toLowerCase()
        .includes(query)
    ) {
      return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === "sla") return b.slaPercent - a.slaPercent;
    if (sortBy === "egress") return a.egressPerGbUsd - b.egressPerGbUsd;
    return a.monthlyPriceUsd - b.monthlyPriceUsd;
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const CAPABILITY_REGISTRY: Record<string, CapabilityDefinition<any, any>> = {
  "workspace.navigate": {
    id: "workspace.navigate",
    label: "Switch Workspace View",
    domain: "catalog",
    description: "Switches active enterprise cockpit tab.",
    inputSchema: navigateInput,
    requiredPermission: "catalog:read",
    riskTier: "READ",
    manualClicksEquivalent: 1,
    estimatedLatencyMs: 25,
    producesStateKeys: ["activeTab"],
    requiresStateKeys: [],
    async execute(state, input: z.infer<typeof navigateInput>) {
      const next = cloneState(state);
      next.activeTab = input.tab;
      return { nextState: next, output: { activeTab: input.tab } };
    },
    verify(_before, after, input) {
      return {
        ok: after.activeTab === input.tab,
        assertion: `activeTab === "${input.tab}"`,
      };
    },
  },

  "catalog.queryProducts": {
    id: "catalog.queryProducts",
    label: "Filter & Rank Product Catalog",
    domain: "catalog",
    description: "Queries enterprise catalog with category, budget, and SLA/egress sorting.",
    inputSchema: queryProductsInput,
    requiredPermission: "catalog:read",
    riskTier: "READ",
    manualClicksEquivalent: 4,
    estimatedLatencyMs: 65,
    producesStateKeys: ["catalog.products"],
    requiresStateKeys: [],
    async execute(
      state,
      input: z.infer<typeof queryProductsInput>,
      ctx: CapabilityContext
    ) {
      const next = cloneState(state);
      const allProducts = ctx.readProducts();
      const filtered = filterAndSortProducts(allProducts, input);
      next.activeTab = "catalog";
      next.catalog.categoryFilter = input.category ?? "All";
      next.catalog.maxPriceUsd = input.maxPriceUsd ?? null;
      next.catalog.searchQuery = input.searchQuery ?? "";
      next.catalog.sortBy = input.sortBy ?? "price";
      next.catalog.products = filtered;
      return {
        nextState: next,
        output: { matchedCount: filtered.length, productIds: filtered.map((p) => p.id) },
      };
    },
    verify(_before, after, _input, output: { matchedCount: number }) {
      const ok = after.activeTab === "catalog" && after.catalog.products.length === output.matchedCount;
      return {
        ok,
        assertion: `catalog.products.length === ${output.matchedCount} on catalog tab`,
      };
    },
  },

  "catalog.compareProducts": {
    id: "catalog.compareProducts",
    label: "Build Comparison Matrix",
    domain: "catalog",
    description: "Selects top matching products and renders side-by-side comparison matrix.",
    inputSchema: compareProductsInput,
    requiredPermission: "catalog:compare",
    riskTier: "READ",
    manualClicksEquivalent: 4,
    estimatedLatencyMs: 45,
    producesStateKeys: ["catalog.comparisonMatrixVisible", "catalog.selectedCompareIds"],
    requiresStateKeys: ["catalog.products"],
    precondition(state) {
      if (state.catalog.products.length < 2) {
        return { ok: false, reason: "Need at least 2 products in catalog view to compare." };
      }
      return { ok: true };
    },
    async execute(
      state,
      input: z.infer<typeof compareProductsInput>,
      ctx: CapabilityContext
    ) {
      const next = cloneState(state);
      const pool = next.catalog.products.length > 0 ? next.catalog.products : ctx.readProducts();
      const targetIds =
        input.productIds && input.productIds.length >= 2
          ? input.productIds.slice(0, input.count)
          : pool.slice(0, input.count).map((p) => p.id);

      next.activeTab = "catalog";
      next.catalog.selectedCompareIds = targetIds;
      next.catalog.comparisonMatrixVisible = true;
      return {
        nextState: next,
        output: { comparedIds: targetIds },
      };
    },
    verify(_before, after, input, output: { comparedIds: string[] }) {
      const expectedCount = Math.min(input.count, output.comparedIds.length);
      const ok =
        after.catalog.comparisonMatrixVisible &&
        after.catalog.selectedCompareIds.length === expectedCount &&
        expectedCount >= 2;
      return {
        ok,
        assertion: `comparisonMatrixVisible === true && selectedCompareIds.length === ${expectedCount}`,
      };
    },
  },

  "payments.queryPayments": {
    id: "payments.queryPayments",
    label: "Filter Payment Ledger",
    domain: "payments",
    description: "Queries payment transactions by status or invoice/customer search.",
    inputSchema: queryPaymentsInput,
    requiredPermission: "payments:read",
    riskTier: "READ",
    manualClicksEquivalent: 3,
    estimatedLatencyMs: 60,
    producesStateKeys: ["payments.records"],
    requiresStateKeys: [],
    async execute(
      state,
      input: z.infer<typeof queryPaymentsInput>,
      ctx: CapabilityContext
    ) {
      const next = cloneState(state);
      const all = ctx.readPayments();
      const status = input.status ?? "ALL";
      const q = input.searchQuery?.trim().toLowerCase() ?? "";

      const filtered = all.filter((p) => {
        if (status !== "ALL" && p.status !== status) return false;
        if (
          q &&
          !`${p.id} ${p.invoiceId} ${p.customerName} ${p.failureCode ?? ""}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      });

      next.activeTab = "payments";
      next.payments.statusFilter = status;
      next.payments.searchQuery = input.searchQuery ?? "";
      next.payments.records = filtered;
      return { nextState: next, output: { count: filtered.length } };
    },
    verify(_before, after, _input, output: { count: number }) {
      return {
        ok: after.activeTab === "payments" && after.payments.records.length === output.count,
        assertion: `payments.records.length === ${output.count} on payments tab`,
      };
    },
  },

  "payments.inspectFailure": {
    id: "payments.inspectFailure",
    label: "Inspect Gateway Failure Trace",
    domain: "payments",
    description: "Loads gateway hop-by-hop failure diagnostics for a target payment.",
    inputSchema: inspectFailureInput,
    requiredPermission: "payments:diagnose",
    riskTier: "READ",
    manualClicksEquivalent: 4,
    estimatedLatencyMs: 90,
    producesStateKeys: ["payments.diagnosticsLoadedForId"],
    requiresStateKeys: [],
    fallbackCapabilityId: "payments.inspectWebhookArchive",
    supportsRetry: true,
    async execute(
      state,
      input: z.infer<typeof inspectFailureInput>,
      ctx: CapabilityContext
    ) {
      if (ctx.chaos.fault === "primary_trace_unavailable") {
        throw new Error("503 Primary Gateway Telemetry Node unreachable.");
      }
      if (ctx.chaos.fault === "gateway_timeout" && ctx.attempt === 1) {
        throw new Error("429/504 Gateway Diagnostic API timed out on attempt 1.");
      }

      const all = ctx.readPayments();
      const target = all.find(
        (p) =>
          p.id.toLowerCase() === input.paymentId.toLowerCase() ||
          p.invoiceId.toLowerCase() === input.paymentId.toLowerCase()
      );
      if (!target) {
        throw new Error(`Payment "${input.paymentId}" not found in ledger.`);
      }

      const next = cloneState(state);
      next.activeTab = "payments";
      next.payments.records = all;
      next.payments.selectedPaymentId = target.id;
      next.payments.diagnosticsLoadedForId = target.id;
      next.payments.diagnosticSource = "primary_gateway";

      if (ctx.chaos.fault === "verification_mismatch") {
        next.payments.diagnosticsLoadedForId = null;
      }

      return {
        nextState: next,
        output: {
          paymentId: target.id,
          failureCode: target.failureCode,
          failureReason: target.failureReason,
          recoverable: target.recoverable,
        },
      };
    },
    verify(_before, after, _input, output: { paymentId: string }) {
      const ok =
        after.payments.selectedPaymentId === output.paymentId &&
        after.payments.diagnosticsLoadedForId === output.paymentId;
      return {
        ok,
        assertion: `diagnosticsLoadedForId === "${output.paymentId}"`,
      };
    },
  },

  "payments.inspectWebhookArchive": {
    id: "payments.inspectWebhookArchive",
    label: "Fallback: Query Webhook Archive",
    domain: "payments",
    description: "Secondary diagnostic path using immutable webhook archive when live gateway telemetry is down.",
    inputSchema: inspectFailureInput,
    requiredPermission: "payments:diagnose",
    riskTier: "READ",
    manualClicksEquivalent: 5,
    estimatedLatencyMs: 110,
    producesStateKeys: ["payments.diagnosticsLoadedForId"],
    requiresStateKeys: [],
    async execute(
      state,
      input: z.infer<typeof inspectFailureInput>,
      ctx: CapabilityContext
    ) {
      const all = ctx.readPayments();
      const target = all.find(
        (p) =>
          p.id.toLowerCase() === input.paymentId.toLowerCase() ||
          p.invoiceId.toLowerCase() === input.paymentId.toLowerCase()
      );
      if (!target) {
        throw new Error(`Payment "${input.paymentId}" not found in webhook archive.`);
      }

      const next = cloneState(state);
      next.activeTab = "payments";
      next.payments.records = all;
      next.payments.selectedPaymentId = target.id;
      next.payments.diagnosticsLoadedForId = target.id;
      next.payments.diagnosticSource = "webhook_archive";
      return {
        nextState: next,
        output: {
          paymentId: target.id,
          source: "webhook_archive",
          notes: target.webhookArchiveNotes,
        },
      };
    },
    verify(_before, after, _input, output: { paymentId: string }) {
      return {
        ok:
          after.payments.diagnosticsLoadedForId === output.paymentId &&
          after.payments.diagnosticSource === "webhook_archive",
        assertion: `diagnosticSource === "webhook_archive" for ${output.paymentId}`,
      };
    },
  },

  "payments.retryPayment": {
    id: "payments.retryPayment",
    label: "Execute Idempotent Payment Retry",
    domain: "payments",
    description: "Retries a recoverable failed payment via secondary failover processor.",
    inputSchema: retryPaymentInput,
    requiredPermission: "payments:retry",
    riskTier: "MUTATE_SENSITIVE",
    manualClicksEquivalent: 4,
    estimatedLatencyMs: 120,
    producesStateKeys: ["payments.records"],
    requiresStateKeys: ["payments.diagnosticsLoadedForId"],
    async execute(
      state,
      input: z.infer<typeof retryPaymentInput>,
      ctx: CapabilityContext
    ) {
      const all = ctx.readPayments();
      const target = all.find((p) => p.id === input.paymentId);
      if (!target) {
        throw new Error(`Payment ${input.paymentId} not found.`);
      }
      if (!target.recoverable && target.status === "FAILED") {
        throw new Error(
          `Payment ${target.id} has hard decline (${target.failureCode}) and cannot be retried.`
        );
      }

      const rollbackSnapshot = {
        paymentId: target.id,
        previousStatus: target.status,
      };

      const updated = ctx.updatePaymentStatus(target.id, "RECOVERED", {
        step: target.gatewayTrace.length + 1,
        service: "IntentOS Failover Processor",
        status: "OK",
        latencyMs: 142,
        code: "200_RECOVERED",
        detail: input.reason ?? "Idempotent retry succeeded via secondary clearinghouse.",
        timestamp: new Date().toISOString(),
      });

      if (!updated) {
        throw new Error(`Failed to persist retry for ${target.id}`);
      }

      const next = cloneState(state);
      next.payments.records = ctx.readPayments();
      next.payments.selectedPaymentId = target.id;
      return {
        nextState: next,
        output: { paymentId: target.id, newStatus: updated.status },
        rollbackSnapshot,
      };
    },
    verify(_before, after, input) {
      const rec = after.payments.records.find((p) => p.id === input.paymentId);
      return {
        ok: rec?.status === "RECOVERED",
        assertion: `payment[${input.paymentId}].status === "RECOVERED"`,
      };
    },
    async compensate(state, rollbackSnapshot, ctx) {
      const snap = rollbackSnapshot as {
        paymentId: string;
        previousStatus: "FAILED" | "SUCCEEDED" | "RECOVERED" | "REFUNDED";
      };
      ctx.updatePaymentStatus(snap.paymentId, snap.previousStatus);
      const next = cloneState(state);
      next.payments.records = ctx.readPayments();
      return next;
    },
  },

  "payments.issueCreditMemo": {
    id: "payments.issueCreditMemo",
    label: "Issue Credit Memo / Refund",
    domain: "payments",
    description: "Issues a credit memo / refund for a payment record.",
    inputSchema: issueCreditMemoInput,
    requiredPermission: "payments:refund",
    riskTier: "MUTATE_SENSITIVE",
    manualClicksEquivalent: 5,
    estimatedLatencyMs: 115,
    producesStateKeys: ["payments.records"],
    requiresStateKeys: ["payments.diagnosticsLoadedForId"],
    async execute(
      state,
      input: z.infer<typeof issueCreditMemoInput>,
      ctx: CapabilityContext
    ) {
      const all = ctx.readPayments();
      const target = all.find((p) => p.id === input.paymentId);
      if (!target) throw new Error(`Payment ${input.paymentId} not found.`);

      const rollbackSnapshot = {
        paymentId: target.id,
        previousStatus: target.status,
      };

      const updated = ctx.updatePaymentStatus(target.id, "REFUNDED", {
        step: target.gatewayTrace.length + 1,
        service: "Billing Credit Ledger",
        status: "OK",
        latencyMs: 95,
        code: "CREDIT_MEMO_ISSUED",
        detail: input.reason ?? "Credit memo issued by authorized operator.",
        timestamp: new Date().toISOString(),
      });

      const next = cloneState(state);
      next.payments.records = ctx.readPayments();
      return {
        nextState: next,
        output: { paymentId: target.id, newStatus: updated?.status },
        rollbackSnapshot,
      };
    },
    verify(_before, after, input) {
      const rec = after.payments.records.find((p) => p.id === input.paymentId);
      return {
        ok: rec?.status === "REFUNDED",
        assertion: `payment[${input.paymentId}].status === "REFUNDED"`,
      };
    },
    async compensate(state, rollbackSnapshot, ctx) {
      const snap = rollbackSnapshot as {
        paymentId: string;
        previousStatus: "FAILED" | "SUCCEEDED" | "RECOVERED" | "REFUNDED";
      };
      ctx.updatePaymentStatus(snap.paymentId, snap.previousStatus);
      const next = cloneState(state);
      next.payments.records = ctx.readPayments();
      return next;
    },
  },

  "reports.aggregateMetrics": {
    id: "reports.aggregateMetrics",
    label: "Aggregate Period Financial Metrics",
    domain: "reports",
    description: "Computes revenue, failure rate, and root-cause breakdown for the requested period.",
    inputSchema: aggregateMetricsInput,
    requiredPermission: "reports:generate",
    riskTier: "MUTATE_SAFE",
    manualClicksEquivalent: 5,
    estimatedLatencyMs: 95,
    producesStateKeys: ["reports.activeReport"],
    requiresStateKeys: [],
    supportsRetry: true,
    async execute(
      state,
      input: z.infer<typeof aggregateMetricsInput>,
      ctx: CapabilityContext
    ) {
      if (ctx.chaos.fault === "gateway_timeout" && ctx.attempt === 1) {
        throw new Error("Analytics warehouse query timed out on attempt 1.");
      }

      const payments = ctx.readPayments();
      const now = new Date();
      const cutoffDays =
        input.period === "current_month" ? 15 : input.period === "last_month" ? 31 : 90;
      const cutoffMs = now.getTime() - cutoffDays * 24 * 60 * 60 * 1000;

      const scoped = payments.filter((p) => new Date(p.createdAt).getTime() >= cutoffMs);
      const dataset = scoped.length > 0 ? scoped : payments;

      const totalRevenueUsd = dataset
        .filter((p) => p.status === "SUCCEEDED" || p.status === "RECOVERED")
        .reduce((sum, p) => sum + p.amountUsd, 0);
      const failedList = dataset.filter((p) => p.status === "FAILED");
      const failedVolumeUsd = failedList.reduce((sum, p) => sum + p.amountUsd, 0);
      const recoveredVolumeUsd = dataset
        .filter((p) => p.status === "RECOVERED")
        .reduce((sum, p) => sum + p.amountUsd, 0);

      const reasonMap = new Map<string, { count: number; volumeUsd: number }>();
      for (const f of failedList) {
        const key = f.failureCategory ?? "Unknown";
        const cur = reasonMap.get(key) ?? { count: 0, volumeUsd: 0 };
        reasonMap.set(key, {
          count: cur.count + 1,
          volumeUsd: cur.volumeUsd + f.amountUsd,
        });
      }

      const periodLabels: Record<string, string> = {
        last_month: "Last 30 Days (Monthly Close)",
        current_month: "Month-to-Date",
        last_quarter: "Last 90 Days (Quarterly)",
      };

      const report: GeneratedReport = {
        id: `RPT-${Date.now().toString(36).toUpperCase()}`,
        title: input.title ?? `Executive Revenue & Payment Reliability Report`,
        periodLabel: periodLabels[input.period],
        periodStart: new Date(cutoffMs).toISOString().slice(0, 10),
        periodEnd: now.toISOString().slice(0, 10),
        totalRevenueUsd,
        failedVolumeUsd,
        recoveredVolumeUsd,
        totalTransactions: dataset.length,
        failedTransactions: failedList.length,
        failureRatePercent:
          dataset.length > 0
            ? Number(((failedList.length / dataset.length) * 100).toFixed(1))
            : 0,
        topFailureReasons: Array.from(reasonMap.entries()).map(([reason, stats]) => ({
          reason,
          ...stats,
        })),
        createdAt: now.toISOString(),
        createdByRole: ctx.role,
      };

      ctx.saveReport(report);
      const next = cloneState(state);
      next.activeTab = "reports";
      next.reports.period = input.period;
      next.reports.activeReport = report;
      next.reports.history = ctx.listReports();

      return {
        nextState: next,
        output: { reportId: report.id, totalTransactions: report.totalTransactions },
      };
    },
    verify(_before, after, _input, output: { reportId: string }) {
      return {
        ok:
          after.activeTab === "reports" &&
          after.reports.activeReport?.id === output.reportId,
        assertion: `reports.activeReport.id === "${output.reportId}"`,
      };
    },
  },

  "reports.exportReport": {
    id: "reports.exportReport",
    label: "Export Report Artifact",
    domain: "reports",
    description: "Serializes the active executive report to CSV or JSON for download.",
    inputSchema: exportReportInput,
    requiredPermission: "reports:export",
    riskTier: "READ",
    manualClicksEquivalent: 3,
    estimatedLatencyMs: 35,
    producesStateKeys: ["reports.exportedPayload"],
    requiresStateKeys: ["reports.activeReport"],
    precondition(state) {
      if (!state.reports.activeReport) {
        return { ok: false, reason: "No active report generated to export." };
      }
      return { ok: true };
    },
    async execute(
      state,
      input: z.infer<typeof exportReportInput>,
      ctx: CapabilityContext
    ) {
      if (ctx.chaos.fault === "downstream_mutation_failure") {
        throw new Error("Simulated Export Storage 507 Insufficient Quota failure.");
      }
      const rpt = state.reports.activeReport!;
      let payload = "";
      if (input.format === "json") {
        payload = JSON.stringify(rpt, null, 2);
      } else {
        const lines = [
          "report_id,period,total_revenue_usd,failed_volume_usd,recovered_volume_usd,failure_rate_percent",
          `${rpt.id},"${rpt.periodLabel}",${rpt.totalRevenueUsd},${rpt.failedVolumeUsd},${rpt.recoveredVolumeUsd},${rpt.failureRatePercent}`,
          "",
          "failure_category,count,volume_usd",
          ...rpt.topFailureReasons.map(
            (r) => `"${r.reason}",${r.count},${r.volumeUsd}`
          ),
        ];
        payload = lines.join("\n");
      }

      const next = cloneState(state);
      next.reports.lastExportedFormat = input.format;
      next.reports.lastExportedAt = new Date().toISOString();
      next.reports.exportedPayload = payload;
      return {
        nextState: next,
        output: { format: input.format, bytes: payload.length },
      };
    },
    verify(_before, after, input) {
      return {
        ok:
          after.reports.lastExportedFormat === input.format &&
          Boolean(after.reports.exportedPayload),
        assertion: `exportedPayload !== null && format === "${input.format}"`,
      };
    },
  },

  "audit.openTrail": {
    id: "audit.openTrail",
    label: "Open Compliance Audit Ledger",
    domain: "audit",
    description: "Navigates directly to the tamper-evident hash-chained audit ledger.",
    inputSchema: z.object({}),
    requiredPermission: "audit:read",
    riskTier: "READ",
    manualClicksEquivalent: 2,
    estimatedLatencyMs: 20,
    producesStateKeys: ["activeTab"],
    requiresStateKeys: [],
    async execute(state) {
      const next = cloneState(state);
      next.activeTab = "audit";
      return { nextState: next, output: { activeTab: "audit" } };
    },
    verify(_before, after) {
      return {
        ok: after.activeTab === "audit",
        assertion: `activeTab === "audit"`,
      };
    },
  },
};

export function getCapabilityCatalogMetadata(): CapabilityMetadata[] {
  return Object.values(CAPABILITY_REGISTRY).map((cap) => ({
    id: cap.id,
    label: cap.label,
    domain: cap.domain,
    description: cap.description,
    requiredPermission: cap.requiredPermission,
    riskTier: cap.riskTier,
    manualClicksEquivalent: cap.manualClicksEquivalent,
    estimatedLatencyMs: cap.estimatedLatencyMs,
    fallbackCapabilityId: cap.fallbackCapabilityId,
    supportsRetry: Boolean(cap.supportsRetry),
    supportsRollback: Boolean(cap.compensate),
  }));
}

export function createInitialRuntimeState(
  products: ProductRecord[],
  payments: ReturnType<CapabilityContext["readPayments"]>,
  reports: GeneratedReport[]
): AppRuntimeState {
  return {
    activeTab: "catalog",
    catalog: {
      searchQuery: "",
      categoryFilter: "All",
      maxPriceUsd: null,
      sortBy: "price",
      selectedCompareIds: [],
      products,
      comparisonMatrixVisible: false,
    },
    payments: {
      statusFilter: "ALL",
      searchQuery: "",
      selectedPaymentId: null,
      diagnosticsLoadedForId: null,
      diagnosticSource: null,
      records: payments,
    },
    reports: {
      period: "last_month",
      activeReport: reports[0] ?? null,
      lastExportedFormat: null,
      lastExportedAt: null,
      exportedPayload: null,
      history: reports,
    },
  };
}
