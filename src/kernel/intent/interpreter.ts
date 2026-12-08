import { z } from "zod";
import type {
  AppRuntimeState,
  ClarificationField,
  GoalIntentType,
  GoalSpec,
  PaymentRecord,
} from "../types";

const LLMGoalSchema = z.object({
  intentType: z.enum([
    "COMPARE_PRODUCTS",
    "DIAGNOSE_PAYMENT",
    "RECOVER_PAYMENT",
    "GENERATE_REPORT",
    "COMPOUND_RECOVER_AND_REPORT",
    "COMPOUND_COMPARE_AND_REPORT",
    "AUDIT_REVIEW",
    "UNKNOWN",
  ]),
  summary: z.string(),
  parameters: z.record(z.unknown()),
});

export interface InterpretContext {
  payments: PaymentRecord[];
  clarificationAnswers?: Record<string, string>;
  currentState?: AppRuntimeState;
}

function deterministicCompile(
  rawIntent: string,
  ctx: InterpretContext
): GoalSpec {
  const text = rawIntent.trim();
  const lower = text.toLowerCase();
  const answers = ctx.clarificationAnswers ?? {};

  // 1. Audit Trail Review
  if (/\b(audit|compliance|ledger|history|trail|hash)\b/.test(lower)) {
    return {
      rawIntent: text,
      intentType: "AUDIT_REVIEW",
      confidence: 0.96,
      interpreterSource: "deterministic_compiler",
      summary: "Open tamper-evident hash-chained audit trail.",
      parameters: {},
      ambiguities: [],
    };
  }

  // 1b. Cross-Domain Compound Workflow: Recover Payment + Regenerate & Export Report
  const hasPaymentCue = /\b(pay-\d+|inv-\d{4}-\d+|payment|retry|recover|refund|credit)\b/.test(
    lower
  );
  const hasReportCue = /\b(report|export|csv|json|regenerate)\b/.test(lower);
  if (hasPaymentCue && hasReportCue) {
    const idMatch = text.match(/\b(PAY-\d+|INV-\d{4}-\d+)\b/i);
    let paymentId = answers.paymentId;
    if (!paymentId && idMatch) {
      const token = idMatch[1].toUpperCase();
      const found = ctx.payments.find(
        (p) => p.id.toUpperCase() === token || p.invoiceId.toUpperCase() === token
      );
      paymentId = found ? found.id : token;
    }
    if (!paymentId) {
      paymentId = ctx.payments.find((p) => p.status === "FAILED")?.id ?? "PAY-9042";
    }

    const isRefund = /\b(refund|credit)\b/.test(lower);
    const period = lower.includes("quarter")
      ? "last_quarter"
      : lower.includes("current") || lower.includes("this month")
        ? "current_month"
        : "last_month";
    const exportFormat = lower.includes("json") ? "json" : "csv";

    return {
      rawIntent: text,
      intentType: "COMPOUND_RECOVER_AND_REPORT",
      confidence: 0.96,
      interpreterSource: "deterministic_compiler",
      summary: `Cross-domain DAG: Diagnose & ${isRefund ? "refund" : "retry"} ${paymentId}, then regenerate ${period.replace("_", " ")} report (${exportFormat.toUpperCase()}).`,
      parameters: {
        paymentId,
        recoveryAction: isRefund ? "refund" : "retry",
        period,
        exportFormat,
      },
      ambiguities: [],
    };
  }

  // 1c. Parallel Cross-Domain Workflow: Compare Products + Generate Report
  const hasCompareCue = /\b(compare|cloud|storage|sku|skus|plan|plans)\b/.test(lower);
  if (hasCompareCue && hasReportCue && !hasPaymentCue) {
    const countMatch = lower.match(/\b(\d+)\b/);
    const count = countMatch ? Math.min(4, Math.max(2, Number(countMatch[1]))) : 3;
    const budgetMatch = lower.match(/(?:under|below|max|<)\s*\$?\s*(\d+)/i);
    const maxPriceUsd = budgetMatch ? Number(budgetMatch[1]) : null;
    const sortBy = lower.includes("sla")
      ? "sla"
      : lower.includes("egress")
        ? "egress"
        : "price";
    const category =
      lower.includes("storage") || lower.includes("cloud")
        ? "Cloud Storage"
        : "All";
    const period = lower.includes("quarter")
      ? "last_quarter"
      : lower.includes("current") || lower.includes("this month")
        ? "current_month"
        : "last_month";
    const exportFormat = lower.includes("json") ? "json" : "csv";

    return {
      rawIntent: text,
      intentType: "COMPOUND_COMPARE_AND_REPORT",
      confidence: 0.95,
      interpreterSource: "deterministic_compiler",
      summary: `Parallel DAG: Compare ${count} ${category} plans & aggregate ${period.replace("_", " ")} ${exportFormat.toUpperCase()} report concurrently.`,
      parameters: {
        category,
        maxPriceUsd,
        sortBy,
        count,
        period,
        exportFormat,
      },
      ambiguities: [],
    };
  }

  // 2. Payment Forensics / Recovery
  if (
    /\b(pay-\d+|inv-\d{4}-\d+|payment|invoice|failed|failure|refund|credit|retry|recover|charge)\b/.test(
      lower
    ) &&
    !/\b(report|summary|monthly|quarter)\b/.test(lower)
  ) {
    const isRecover = /\b(retry|recover|fix|resolve|refund|credit)\b/.test(lower);
    const isRefund = /\b(refund|credit)\b/.test(lower);
    const intentType: GoalIntentType = isRecover ? "RECOVER_PAYMENT" : "DIAGNOSE_PAYMENT";

    let paymentId = answers.paymentId;
    if (!paymentId) {
      const idMatch = text.match(/\b(PAY-\d+|INV-\d{4}-\d+)\b/i);
      if (idMatch) {
        const token = idMatch[1].toUpperCase();
        const found = ctx.payments.find(
          (p) => p.id.toUpperCase() === token || p.invoiceId.toUpperCase() === token
        );
        paymentId = found ? found.id : token;
      } else {
        // Match by customer name
        const failedPayments = ctx.payments.filter((p) => p.status === "FAILED");
        const customerMatches = failedPayments.filter((p) => {
          const firstWord = p.customerName.toLowerCase().split(" ")[0];
          return lower.includes(firstWord);
        });

        if (customerMatches.length === 1) {
          paymentId = customerMatches[0].id;
        } else if (customerMatches.length > 1) {
          return {
            rawIntent: text,
            intentType,
            confidence: 0.88,
            interpreterSource: "deterministic_compiler",
            summary: `Disambiguate target failed payment for customer (${customerMatches.length} matches).`,
            parameters: {
              recoveryAction: isRefund ? "refund" : "retry",
            },
            ambiguities: [
              {
                key: "paymentId",
                label: "Multiple failed payments match your query. Select target transaction:",
                type: "select",
                required: true,
                options: customerMatches.map((m) => ({
                  value: m.id,
                  label: `${m.id} (${m.invoiceId}) — $${m.amountUsd.toLocaleString()}`,
                  meta: `${m.failureCode} · ${m.customerName}`,
                })),
              },
            ],
          };
        } else if (
          /\b(it|that|this|selected|current)\b/.test(lower) &&
          (ctx.currentState?.payments.diagnosticsLoadedForId ||
            ctx.currentState?.payments.selectedPaymentId)
        ) {
          const resolved =
            ctx.currentState.payments.diagnosticsLoadedForId ??
            ctx.currentState.payments.selectedPaymentId;
          if (resolved) paymentId = resolved;
        } else if (lower.includes("latest") || lower.includes("last")) {
          paymentId = failedPayments[0]?.id;
        }
      }
    }

    const ambiguities: ClarificationField[] = [];
    if (!paymentId) {
      const failedOptions = ctx.payments
        .filter((p) => p.status === "FAILED")
        .map((m) => ({
          value: m.id,
          label: `${m.id} — ${m.customerName} ($${m.amountUsd.toLocaleString()})`,
          meta: m.failureCode ?? "FAILED",
        }));
      ambiguities.push({
        key: "paymentId",
        label: "Which failed payment should WebIntentOS inspect?",
        type: "select",
        required: true,
        options: failedOptions,
      });
    }

    return {
      rawIntent: text,
      intentType,
      confidence: paymentId ? 0.95 : 0.78,
      interpreterSource: "deterministic_compiler",
      summary: isRecover
        ? `Diagnose ${paymentId ?? "payment"} and execute ${isRefund ? "credit memo" : "idempotent retry"}.`
        : `Inspect gateway failure trace for ${paymentId ?? "target payment"}.`,
      parameters: {
        paymentId,
        recoveryAction: answers.recoveryAction ?? (isRefund ? "refund" : "retry"),
        reason: answers.reason,
      },
      ambiguities,
    };
  }

  // 3. Report Generation & Export
  if (/\b(report|analytics|revenue|metrics|data|export|csv|summary|monthly|quarter)\b/.test(lower)) {
    const period = lower.includes("quarter")
      ? "last_quarter"
      : lower.includes("current") || lower.includes("this month")
        ? "current_month"
        : "last_month";

    const exportFormat = lower.includes("json")
      ? "json"
      : lower.includes("csv") || lower.includes("export") || lower.includes("prepare")
        ? "csv"
        : undefined;

    const exportOnly =
      Boolean(ctx.currentState?.reports.activeReport) &&
      /\b(export|download)\b/.test(lower) &&
      /\b(it|this|current|report)\b/.test(lower) &&
      !/\b(prepare|generate|regenerate|last month|quarter|current month)\b/.test(
        lower
      );

    return {
      rawIntent: text,
      intentType: "GENERATE_REPORT",
      confidence: 0.94,
      interpreterSource: "deterministic_compiler",
      summary: exportOnly
        ? `Export active report as ${(exportFormat ?? "csv").toUpperCase()}.`
        : `Aggregate ${period.replace("_", " ")} financial metrics${exportFormat ? ` and export ${exportFormat.toUpperCase()}` : ""}.`,
      parameters: {
        period,
        exportFormat: exportFormat ?? "csv",
        exportOnly,
      },
      ambiguities: [],
    };
  }

  // 4. Product Comparison
  if (/\b(compare|product|products|plan|plans|storage|sku|vendor|pricing|sla|egress)\b/.test(lower)) {
    const countMatch = lower.match(/\b(\d+)\b/);
    const count = countMatch ? Math.min(4, Math.max(2, Number(countMatch[1]))) : 3;

    const budgetMatch = lower.match(/(?:under|below|max|<)\s*\$?\s*(\d+)/i);
    const maxPriceUsd = budgetMatch ? Number(budgetMatch[1]) : null;

    let category = answers.category;
    if (!category) {
      if (lower.includes("storage") || lower.includes("s3") || lower.includes("cloud")) {
        category = "Cloud Storage";
      } else if (lower.includes("payment") || lower.includes("gateway")) {
        category = "Payment Infra";
      } else if (lower.includes("analytics") || lower.includes("bi")) {
        category = "Analytics";
      }
    }

    let sortBy = answers.sortBy as "price" | "sla" | "egress" | undefined;
    if (!sortBy) {
      if (lower.includes("sla") || lower.includes("reliability") || lower.includes("uptime")) {
        sortBy = "sla";
      } else if (lower.includes("egress") || lower.includes("bandwidth")) {
        sortBy = "egress";
      } else if (lower.includes("price") || lower.includes("cheap") || lower.includes("cost")) {
        sortBy = "price";
      }
    }

    const ambiguities: ClarificationField[] = [];
    // If prompt is super vague like "compare these products" with no category & no sort metric
    if (!category && !sortBy && !maxPriceUsd) {
      ambiguities.push({
        key: "sortBy",
        label: "Primary comparison priority",
        type: "select",
        required: true,
        options: [
          { value: "sla", label: "Highest SLA Reliability", meta: "99.95% – 99.999%" },
          { value: "price", label: "Lowest Monthly Price", meta: "Cost-optimized" },
          { value: "egress", label: "Lowest Egress Cost ($/GB)", meta: "Bandwidth-heavy" },
        ],
      });
    }

    return {
      rawIntent: text,
      intentType: "COMPARE_PRODUCTS",
      confidence: ambiguities.length === 0 ? 0.95 : 0.74,
      interpreterSource: "deterministic_compiler",
      summary: `Filter ${category ?? "all"} catalog${maxPriceUsd ? ` under $${maxPriceUsd}/mo` : ""} and build ${count}-way comparison matrix.`,
      parameters: {
        category: category ?? "All",
        maxPriceUsd,
        sortBy: sortBy ?? "price",
        count,
      },
      ambiguities,
    };
  }

  return {
    rawIntent: text,
    intentType: "UNKNOWN",
    confidence: 0.2,
    interpreterSource: "deterministic_compiler",
    summary: "Unable to map prompt to a registered application capability.",
    parameters: {},
    ambiguities: [
      {
        key: "goalPreset",
        label: "Could not classify intent automatically. Choose an objective:",
        type: "select",
        required: true,
        options: [
          { value: "COMPARE_PRODUCTS", label: "Compare top 3 cloud storage products by SLA" },
          { value: "DIAGNOSE_PAYMENT", label: "Diagnose failed payment PAY-9042" },
          { value: "GENERATE_REPORT", label: "Prepare last month's revenue & failure report (CSV)" },
        ],
      },
    ],
  };
}

async function tryLlmInterpret(
  rawIntent: string
): Promise<z.infer<typeof LLMGoalSchema> | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Extract intentType (COMPARE_PRODUCTS | DIAGNOSE_PAYMENT | RECOVER_PAYMENT | GENERATE_REPORT | AUDIT_REVIEW | UNKNOWN), summary, and parameters JSON.",
          },
          { role: "user", content: rawIntent },
        ],
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) return null;
    return LLMGoalSchema.parse(JSON.parse(content));
  } catch {
    return null;
  }
}

export async function interpretIntent(
  rawIntent: string,
  ctx: InterpretContext
): Promise<GoalSpec> {
  const preset = ctx.clarificationAnswers?.goalPreset;
  if (preset === "COMPARE_PRODUCTS") {
    return deterministicCompile("Compare top 3 cloud storage products by SLA", ctx);
  }
  if (preset === "DIAGNOSE_PAYMENT") {
    return deterministicCompile("Find why payment PAY-9042 failed", ctx);
  }
  if (preset === "GENERATE_REPORT") {
    return deterministicCompile("Prepare report using last month's data and export csv", ctx);
  }

  const compiled = deterministicCompile(rawIntent, ctx);

  // If deterministic compiler is confident and has no ambiguities, return immediately for sub-5ms planning.
  if (compiled.intentType !== "UNKNOWN") {
    return compiled;
  }

  const llmParsed = await tryLlmInterpret(rawIntent);
  if (llmParsed && llmParsed.intentType !== "UNKNOWN") {
    return {
      rawIntent,
      intentType: llmParsed.intentType,
      confidence: 0.9,
      interpreterSource: "llm",
      summary: llmParsed.summary,
      parameters: llmParsed.parameters,
      ambiguities: [],
    };
  }

  return compiled;
}
