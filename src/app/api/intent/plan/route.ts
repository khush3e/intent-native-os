import { NextResponse } from "next/server";
import { z } from "zod";
import { createInitialRuntimeState } from "@/kernel/capabilities/registry";
import {
  listPayments,
  listProducts,
  listReportsFromDb,
} from "@/kernel/db/client";
import { interpretIntent } from "@/kernel/intent/interpreter";
import { buildShortestWorkflowDAG } from "@/kernel/planner/dag-planner";
import type { AppRuntimeState, RoleId } from "@/kernel/types";

const PlanRequestSchema = z.object({
  rawIntent: z.string().min(1),
  role: z.enum(["viewer", "support_analyst", "finance_operator", "enterprise_admin"]),
  currentState: z.unknown().optional(),
  clarificationAnswers: z.record(z.string()).optional(),
});

export async function POST(req: Request) {
  try {
    const body = PlanRequestSchema.parse(await req.json());
    const payments = listPayments();
    const state =
      (body.currentState as AppRuntimeState | undefined) ??
      createInitialRuntimeState(listProducts(), payments, listReportsFromDb());

    const goal = await interpretIntent(body.rawIntent, {
      payments,
      clarificationAnswers: body.clarificationAnswers,
      currentState: state,
    });

    const dag = buildShortestWorkflowDAG(goal, state, body.role as RoleId);
    return NextResponse.json({ goal, dag });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to plan workflow" },
      { status: 400 }
    );
  }
}
