import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import type {
  GeneratedReport,
  GatewayHop,
  PaymentRecord,
  ProductRecord,
} from "../types";
import { SEED_PAYMENTS, SEED_PRODUCTS } from "./seed";

let dbInstance: DatabaseSync | null = null;

function getDbPath(): string {
  const dataDir = path.join(process.cwd(), ".data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, "webintentos.sqlite");
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const db = new DatabaseSync(getDbPath());
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      sku TEXT NOT NULL,
      name TEXT NOT NULL,
      vendor TEXT NOT NULL,
      category TEXT NOT NULL,
      monthly_price_usd REAL NOT NULL,
      sla_percent REAL NOT NULL,
      egress_per_gb_usd REAL NOT NULL,
      max_throughput_gbps INTEGER NOT NULL,
      compliance_json TEXT NOT NULL,
      region_count INTEGER NOT NULL,
      summary TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      amount_usd REAL NOT NULL,
      currency TEXT NOT NULL,
      status TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      failure_code TEXT,
      failure_category TEXT,
      failure_reason TEXT,
      recoverable INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      gateway_trace_json TEXT NOT NULL,
      webhook_archive_notes TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      period_label TEXT NOT NULL,
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      total_revenue_usd REAL NOT NULL,
      failed_volume_usd REAL NOT NULL,
      recovered_volume_usd REAL NOT NULL,
      total_transactions INTEGER NOT NULL,
      failed_transactions INTEGER NOT NULL,
      failure_rate_percent REAL NOT NULL,
      top_failure_reasons_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      created_by_role TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      trace_id TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      role TEXT NOT NULL,
      raw_intent TEXT NOT NULL,
      intent_type TEXT NOT NULL,
      status TEXT NOT NULL,
      dag_json TEXT NOT NULL,
      steps_json TEXT NOT NULL,
      state_diff_json TEXT NOT NULL,
      policy_summary TEXT NOT NULL,
      clicks_saved INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      prev_hash TEXT NOT NULL,
      entry_hash TEXT NOT NULL
    );
  `);

  seedIfEmpty(db);
  dbInstance = db;
  return db;
}

function seedIfEmpty(db: DatabaseSync): void {
  const prodCountRow = db
    .prepare("SELECT COUNT(*) as count FROM products")
    .get() as { count: number };

  if (prodCountRow.count === 0) {
    const insertProd = db.prepare(`
      INSERT INTO products (
        id, sku, name, vendor, category, monthly_price_usd, sla_percent,
        egress_per_gb_usd, max_throughput_gbps, compliance_json, region_count, summary
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of SEED_PRODUCTS) {
      insertProd.run(
        p.id,
        p.sku,
        p.name,
        p.vendor,
        p.category,
        p.monthlyPriceUsd,
        p.slaPercent,
        p.egressPerGbUsd,
        p.maxThroughputGbps,
        JSON.stringify(p.compliance),
        p.regionCount,
        p.summary
      );
    }
  }

  const payCountRow = db
    .prepare("SELECT COUNT(*) as count FROM payments")
    .get() as { count: number };

  if (payCountRow.count === 0) {
    const insertPay = db.prepare(`
      INSERT INTO payments (
        id, invoice_id, customer_name, amount_usd, currency, status,
        payment_method, failure_code, failure_category, failure_reason,
        recoverable, created_at, gateway_trace_json, webhook_archive_notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const pay of SEED_PAYMENTS) {
      insertPay.run(
        pay.id,
        pay.invoiceId,
        pay.customerName,
        pay.amountUsd,
        pay.currency,
        pay.status,
        pay.paymentMethod,
        pay.failureCode,
        pay.failureCategory,
        pay.failureReason,
        pay.recoverable ? 1 : 0,
        pay.createdAt,
        JSON.stringify(pay.gatewayTrace),
        pay.webhookArchiveNotes
      );
    }
  }
}

export function listProducts(): ProductRecord[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM products ORDER BY monthly_price_usd ASC").all() as Array<
    Record<string, unknown>
  >;
  return rows.map((r) => ({
    id: String(r.id),
    sku: String(r.sku),
    name: String(r.name),
    vendor: String(r.vendor),
    category: String(r.category),
    monthlyPriceUsd: Number(r.monthly_price_usd),
    slaPercent: Number(r.sla_percent),
    egressPerGbUsd: Number(r.egress_per_gb_usd),
    maxThroughputGbps: Number(r.max_throughput_gbps),
    compliance: JSON.parse(String(r.compliance_json)) as string[],
    regionCount: Number(r.region_count),
    summary: String(r.summary),
  }));
}

export function listPayments(): PaymentRecord[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM payments ORDER BY created_at DESC").all() as Array<
    Record<string, unknown>
  >;
  return rows.map(mapPaymentRow);
}

function mapPaymentRow(r: Record<string, unknown>): PaymentRecord {
  return {
    id: String(r.id),
    invoiceId: String(r.invoice_id),
    customerName: String(r.customer_name),
    amountUsd: Number(r.amount_usd),
    currency: String(r.currency),
    status: String(r.status) as PaymentRecord["status"],
    paymentMethod: String(r.payment_method),
    failureCode: r.failure_code ? String(r.failure_code) : null,
    failureCategory: r.failure_category ? String(r.failure_category) : null,
    failureReason: r.failure_reason ? String(r.failure_reason) : null,
    recoverable: Boolean(r.recoverable),
    createdAt: String(r.created_at),
    gatewayTrace: JSON.parse(String(r.gateway_trace_json)) as GatewayHop[],
    webhookArchiveNotes: String(r.webhook_archive_notes),
  };
}

export function updatePaymentInDb(
  paymentId: string,
  nextStatus: PaymentRecord["status"],
  extraHop?: GatewayHop
): PaymentRecord | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM payments WHERE id = ?").get(paymentId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;

  const existing = mapPaymentRow(row);
  const updatedTrace = extraHop
    ? [...existing.gatewayTrace, extraHop]
    : existing.gatewayTrace;

  const nextRecoverable =
    nextStatus === "FAILED"
      ? existing.failureCode !== "ERR_CARD_EXPIRED"
      : false;

  db.prepare(
    `UPDATE payments
     SET status = ?, recoverable = ?, gateway_trace_json = ?
     WHERE id = ?`
  ).run(nextStatus, nextRecoverable ? 1 : 0, JSON.stringify(updatedTrace), paymentId);

  const updated = db.prepare("SELECT * FROM payments WHERE id = ?").get(paymentId) as Record<
    string,
    unknown
  >;
  return mapPaymentRow(updated);
}

export function saveReportInDb(report: GeneratedReport): void {
  const db = getDb();
  db.prepare(
    `INSERT OR REPLACE INTO reports (
      id, title, period_label, period_start, period_end,
      total_revenue_usd, failed_volume_usd, recovered_volume_usd,
      total_transactions, failed_transactions, failure_rate_percent,
      top_failure_reasons_json, created_at, created_by_role
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    report.id,
    report.title,
    report.periodLabel,
    report.periodStart,
    report.periodEnd,
    report.totalRevenueUsd,
    report.failedVolumeUsd,
    report.recoveredVolumeUsd,
    report.totalTransactions,
    report.failedTransactions,
    report.failureRatePercent,
    JSON.stringify(report.topFailureReasons),
    report.createdAt,
    report.createdByRole
  );
}

export function listReportsFromDb(): GeneratedReport[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM reports ORDER BY created_at DESC").all() as Array<
    Record<string, unknown>
  >;
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    periodLabel: String(r.period_label),
    periodStart: String(r.period_start),
    periodEnd: String(r.period_end),
    totalRevenueUsd: Number(r.total_revenue_usd),
    failedVolumeUsd: Number(r.failed_volume_usd),
    recoveredVolumeUsd: Number(r.recovered_volume_usd),
    totalTransactions: Number(r.total_transactions),
    failedTransactions: Number(r.failed_transactions),
    failureRatePercent: Number(r.failure_rate_percent),
    topFailureReasons: JSON.parse(String(r.top_failure_reasons_json)),
    createdAt: String(r.created_at),
    createdByRole: String(r.created_by_role) as GeneratedReport["createdByRole"],
  }));
}

export function resetDemoDatabase(): void {
  const db = getDb();
  db.exec(`
    DELETE FROM products;
    DELETE FROM payments;
    DELETE FROM reports;
    DELETE FROM audit_logs;
  `);
  seedIfEmpty(db);
}
