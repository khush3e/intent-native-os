import { z } from "zod";
import { createInitialRuntimeState } from "@/kernel/capabilities/registry";
import { listAuditLogs, verifyAuditChain } from "@/kernel/db/audit";
import {
  listPayments,
  listProducts,
  listReportsFromDb,
  saveReportInDb,
  updatePaymentInDb,
} from "@/kernel/db/client";
import { executeWorkflowDAG } from "@/kernel/executor/runtime";
import { interpretIntent } from "@/kernel/intent/interpreter";
import { buildShortestWorkflowDAG } from "@/kernel/planner/dag-planner";
import type {
  AppRuntimeState,
  ChaosConfig,
  ExecutionStreamEvent,
  RoleId,
} from "@/kernel/types";

const StreamExecuteSchema = z.object({
  rawIntent: z.string().min(1),
  role: z.enum(["viewer", "support_analyst", "finance_operator", "enterprise_admin"]),
  actorName: z.string().default("Alex Rivera"),
  currentState: z.unknown().optional(),
  chaos: z
    .object({
      fault: z.enum([
        "none",
        "gateway_timeout",
        "primary_trace_unavailable",
        "verification_mismatch",
        "downstream_mutation_failure",
      ]),
      targetCapabilityId: z.string().optional(),
    })
    .optional(),
  approvedNodeIds: z.array(z.string()).optional(),
  clarificationAnswers: z.record(z.string()).optional(),
  dryRun: z.boolean().optional(),
  abacThresholdUsd: z.number().nonnegative().optional(),
});

export async function POST(req: Request) {
  try {
    const body = StreamExecuteSchema.parse(await req.json());
    const payments = listPayments();

    const state =
      (body.currentState as AppRuntimeState | undefined) ??
      createInitialRuntimeState(listProducts(), payments, listReportsFromDb());

    state.catalog.products =
      state.catalog.products.length > 0 ? state.catalog.products : listProducts();
    state.payments.records = payments;

    const goal = await interpretIntent(body.rawIntent, {
      payments,
      clarificationAnswers: body.clarificationAnswers,
      currentState: state,
    });

    const approvedSet = new Set(body.approvedNodeIds ?? []);
    const dag = buildShortestWorkflowDAG(
      goal,
      state,
      body.role as RoleId,
      approvedSet,
      body.abacThresholdUsd
    );

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: ExecutionStreamEvent) => {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
          );
        };

        try {
          const result = await executeWorkflowDAG({
            dag,
            initialState: state,
            role: body.role as RoleId,
            actorName: body.actorName,
            chaos: (body.chaos as ChaosConfig | undefined) ?? { fault: "none" },
            approvedNodeIds: approvedSet,
            dryRun: body.dryRun,
            stepDelayMs: 280,
            onEvent: send,
            contextBuilders: {
              readProducts: listProducts,
              readPayments: listPayments,
              updatePaymentStatus: updatePaymentInDb,
              saveReport: saveReportInDb,
              listReports: listReportsFromDb,
            },
          });

          send({
            type: "workflow_finished",
            result,
            auditLogs: listAuditLogs(50),
            chainVerification: verifyAuditChain(),
          });
        } catch (err) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                type: "error",
                error: err instanceof Error ? err.message : "Stream execution error",
              })}\n\n`
            )
          );
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Invalid stream request",
      }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }
}
