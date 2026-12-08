import crypto from "node:crypto";
import type { AuditLogEntry, ExecutionResult } from "../types";
import { getDb } from "./client";

const GENESIS_HASH = "0".repeat(64);

function computeEntryHash(payload: {
  id: string;
  traceId: string;
  timestamp: string;
  actorName: string;
  role: string;
  rawIntent: string;
  intentType: string;
  status: string;
  dagJson: string;
  stepsJson: string;
  stateDiffJson: string;
  policySummary: string;
  clicksSaved: number;
  durationMs: number;
  prevHash: string;
}): string {
  const canonical = JSON.stringify([
    payload.id,
    payload.traceId,
    payload.timestamp,
    payload.actorName,
    payload.role,
    payload.rawIntent,
    payload.intentType,
    payload.status,
    payload.dagJson,
    payload.stepsJson,
    payload.stateDiffJson,
    payload.policySummary,
    payload.clicksSaved,
    payload.durationMs,
    payload.prevHash,
  ]);
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

export function appendAuditLog(result: ExecutionResult): AuditLogEntry {
  const db = getDb();
  const lastRow = db
    .prepare("SELECT entry_hash FROM audit_logs ORDER BY rowid DESC LIMIT 1")
    .get() as { entry_hash: string } | undefined;

  const prevHash = lastRow ? lastRow.entry_hash : GENESIS_HASH;
  const id = `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const timestamp = new Date().toISOString();

  const policySummary =
    result.dag.blockedReasons.length > 0
      ? `BLOCKED: ${result.dag.blockedReasons.join("; ")}`
      : result.pendingApprovalNodeIds.length > 0
        ? `PENDING_HITL: ${result.pendingApprovalNodeIds.join(", ")}`
        : "ALL_POLICIES_SATISFIED";

  const dagJson = JSON.stringify(result.dag);
  const stepsJson = JSON.stringify(result.steps);
  const stateDiffJson = JSON.stringify(result.totalDiff);

  const entryHash = computeEntryHash({
    id,
    traceId: result.traceId,
    timestamp,
    actorName: result.actorName,
    role: result.role,
    rawIntent: result.rawIntent,
    intentType: result.dag.goal.intentType,
    status: result.status,
    dagJson,
    stepsJson,
    stateDiffJson,
    policySummary,
    clicksSaved: result.dag.clicksSaved,
    durationMs: result.totalDurationMs,
    prevHash,
  });

  db.prepare(
    `INSERT INTO audit_logs (
      id, trace_id, timestamp, actor_name, role, raw_intent, intent_type,
      status, dag_json, steps_json, state_diff_json, policy_summary,
      clicks_saved, duration_ms, prev_hash, entry_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    result.traceId,
    timestamp,
    result.actorName,
    result.role,
    result.rawIntent,
    result.dag.goal.intentType,
    result.status,
    dagJson,
    stepsJson,
    stateDiffJson,
    policySummary,
    result.dag.clicksSaved,
    result.totalDurationMs,
    prevHash,
    entryHash
  );

  return {
    id,
    traceId: result.traceId,
    timestamp,
    actorName: result.actorName,
    role: result.role,
    rawIntent: result.rawIntent,
    intentType: result.dag.goal.intentType,
    status: result.status,
    dagJson,
    stepsJson,
    stateDiffJson,
    policySummary,
    clicksSaved: result.dag.clicksSaved,
    durationMs: result.totalDurationMs,
    prevHash,
    entryHash,
  };
}

export function listAuditLogs(limit = 50): AuditLogEntry[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM audit_logs ORDER BY rowid DESC LIMIT ?")
    .all(limit) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    traceId: String(r.trace_id),
    timestamp: String(r.timestamp),
    actorName: String(r.actor_name),
    role: String(r.role) as AuditLogEntry["role"],
    rawIntent: String(r.raw_intent),
    intentType: String(r.intent_type) as AuditLogEntry["intentType"],
    status: String(r.status) as AuditLogEntry["status"],
    dagJson: String(r.dag_json),
    stepsJson: String(r.steps_json),
    stateDiffJson: String(r.state_diff_json),
    policySummary: String(r.policy_summary),
    clicksSaved: Number(r.clicks_saved),
    durationMs: Number(r.duration_ms),
    prevHash: String(r.prev_hash),
    entryHash: String(r.entry_hash),
  }));
}

export function verifyAuditChain(): {
  valid: boolean;
  totalEntries: number;
  brokenAtId?: string;
} {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM audit_logs ORDER BY rowid ASC")
    .all() as Array<Record<string, unknown>>;

  let expectedPrevHash = GENESIS_HASH;
  for (const r of rows) {
    const prevHash = String(r.prev_hash);
    if (prevHash !== expectedPrevHash) {
      return {
        valid: false,
        totalEntries: rows.length,
        brokenAtId: String(r.id),
      };
    }

    const recomputed = computeEntryHash({
      id: String(r.id),
      traceId: String(r.trace_id),
      timestamp: String(r.timestamp),
      actorName: String(r.actor_name),
      role: String(r.role),
      rawIntent: String(r.raw_intent),
      intentType: String(r.intent_type),
      status: String(r.status),
      dagJson: String(r.dag_json),
      stepsJson: String(r.steps_json),
      stateDiffJson: String(r.state_diff_json),
      policySummary: String(r.policy_summary),
      clicksSaved: Number(r.clicks_saved),
      durationMs: Number(r.duration_ms),
      prevHash,
    });

    if (recomputed !== String(r.entry_hash)) {
      return {
        valid: false,
        totalEntries: rows.length,
        brokenAtId: String(r.id),
      };
    }

    expectedPrevHash = String(r.entry_hash);
  }

  return { valid: true, totalEntries: rows.length };
}

export function toggleTamperAuditEntry(id: string): {
  tampered: boolean;
  verification: ReturnType<typeof verifyAuditChain>;
} {
  const db = getDb();
  const row = db
    .prepare("SELECT id, raw_intent FROM audit_logs WHERE id = ?")
    .get(id) as { id: string; raw_intent: string } | undefined;

  if (!row) {
    return { tampered: false, verification: verifyAuditChain() };
  }

  const marker = " [TAMPERED]";
  const isCurrentlyTampered = row.raw_intent.endsWith(marker);
  const nextIntent = isCurrentlyTampered
    ? row.raw_intent.slice(0, -marker.length)
    : `${row.raw_intent}${marker}`;

  db.prepare("UPDATE audit_logs SET raw_intent = ? WHERE id = ?").run(
    nextIntent,
    id
  );

  return {
    tampered: !isCurrentlyTampered,
    verification: verifyAuditChain(),
  };
}
