import { NextResponse } from "next/server";
import { z } from "zod";
import {
  listAuditLogs,
  toggleTamperAuditEntry,
  verifyAuditChain,
} from "@/kernel/db/audit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format");
  const entries = listAuditLogs(100);
  const verification = verifyAuditChain();

  if (format === "json") {
    return new NextResponse(JSON.stringify({ verification, entries }, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": 'attachment; filename="webintentos-audit-ledger.json"',
      },
    });
  }

  return NextResponse.json({ entries, verification });
}

const TamperSchema = z.object({
  id: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const body = TamperSchema.parse(await req.json());
    const outcome = toggleTamperAuditEntry(body.id);
    return NextResponse.json({
      tampered: outcome.tampered,
      verification: outcome.verification,
      entries: listAuditLogs(50),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Tamper test failed" },
      { status: 400 }
    );
  }
}
