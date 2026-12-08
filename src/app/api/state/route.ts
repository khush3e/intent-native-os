import { NextResponse } from "next/server";
import { createInitialRuntimeState } from "@/kernel/capabilities/registry";
import { listAuditLogs, verifyAuditChain } from "@/kernel/db/audit";
import {
  listPayments,
  listProducts,
  listReportsFromDb,
  resetDemoDatabase,
} from "@/kernel/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const state = createInitialRuntimeState(
    listProducts(),
    listPayments(),
    listReportsFromDb()
  );
  const auditLogs = listAuditLogs(50);
  const chainVerification = verifyAuditChain();

  return NextResponse.json({
    state,
    auditLogs,
    chainVerification,
  });
}

export async function DELETE() {
  resetDemoDatabase();
  const state = createInitialRuntimeState(
    listProducts(),
    listPayments(),
    listReportsFromDb()
  );
  return NextResponse.json({
    state,
    auditLogs: listAuditLogs(50),
    chainVerification: verifyAuditChain(),
  });
}
