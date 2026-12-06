import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import path from "node:path";
import { POST as importRoute } from "../app/api/import/route";
import { auditLogs, members, transactionItems, transactions } from "../lib/db/schema";
import {
  RECONCILE_HTM_AUDIT_ACTION,
  assertLocalDatabaseUrl,
  parseReconcileHtmCsv,
  previewHtmReconciliation,
  writeHtmReconciliation,
  type ReconcileHtmInputRow,
} from "../lib/members/reconcile-htm";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { FIXTURE_PATH } from "./helpers/fixture";
import { buildImportRequest } from "./helpers/import-request";
import { getWallet } from "./helpers/members";

const CSV_PATH = path.join(process.cwd(), "wip", "rekonsiliasi-htm-112.csv");
const EXPECTED_TOTAL = 9_520_000;

async function loadRows(): Promise<ReconcileHtmInputRow[]> {
  return parseReconcileHtmCsv(await Bun.file(CSV_PATH).text());
}

async function importCanonicalFixture(): Promise<void> {
  const cookie = await validSessionCookie();
  const request = await buildImportRequest({
    filePath: FIXTURE_PATH,
    initialBalanceMuni: 2_051_400,
    initialBalanceRiri: 0,
    cookie,
  });
  const response = await importRoute(request);
  expect(response.status).toBe(200);
}

async function activeHtmTransactions() {
  const db = getTestDb();
  return db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.type, "DEBET"),
        eq(transactions.paymentType, "HTM"),
        eq(transactions.isDeleted, false),
      ),
    );
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

describe("AT-19 - rekonsiliasi HTM dari CSV 112 baris", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
    await importCanonicalFixture();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("pratinjau 112 baris tidak mengubah database", async () => {
    const db = getTestDb();
    const rows = await loadRows();
    const before = await db.select().from(transactions);

    const preview = await previewHtmReconciliation(db, rows, {
      source: "wip/rekonsiliasi-htm-112.csv",
    });

    const after = await db.select().from(transactions);

    expect(before).toHaveLength(after.length);
    expect(preview.totals.rowCount).toBe(112);
    expect(preview.totals.readyCount).toBe(112);
    expect(preview.totals.skippedCount).toBe(0);
    expect(preview.totals.missingCount).toBe(0);
    expect(preview.totals.totalAmount).toBe(EXPECTED_TOTAL);
    expect(preview.totals.byMethod.Cash).toEqual({ count: 22, totalAmount: 1_870_000 });
    expect(preview.totals.byMethod.Transfer).toEqual({ count: 90, totalAmount: 7_650_000 });
    expect(preview.totals.byWallet["Muni (DANA)"]).toEqual({
      count: 112,
      totalAmount: EXPECTED_TOTAL,
    });
    expect(preview.rows.every((row) => row.walletIsDefault)).toBe(true);
    expect(preview.rows.every((row) => row.hasActiveHtmDebet === false)).toBe(true);

    const names = new Set(preview.rows.map((row) => normalizeName(row.name)));
    expect(names.has("suci lestari")).toBe(false);
    expect(names.has("phasacola grey kalista")).toBe(false);
    expect(names.has("raniah")).toBe(false);
    expect(names.has("aristo rizki")).toBe(false);
  });

  it("menulis 112 DEBET HTM dengan total, metode, dan dompet yang benar", async () => {
    const db = getTestDb();
    const rows = await loadRows();
    const muniDana = await getWallet("Muni (DANA)");

    const result = await writeHtmReconciliation(db, rows, {
      confirm: true,
      source: "wip/rekonsiliasi-htm-112.csv",
      expectedRowCount: 112,
      expectedTotalAmount: EXPECTED_TOTAL,
    });

    expect(result.ok).toBe(true);
    expect(result.databaseHost).toBe("127.0.0.1");
    expect(result.databaseName).toBe("kamoe_test");
    expect(result.insertedCount).toBe(112);
    expect(result.insertedTotal).toBe(EXPECTED_TOTAL);
    expect(result.skippedCount).toBe(0);
    expect(result.byMethod.Cash).toEqual({ count: 22, totalAmount: 1_870_000 });
    expect(result.byMethod.Transfer).toEqual({ count: 90, totalAmount: 7_650_000 });
    expect(result.byWallet["Muni (DANA)"]).toEqual({
      count: 112,
      totalAmount: EXPECTED_TOTAL,
    });
    expect(result.batches).toHaveLength(12);

    const htmTransactions = await activeHtmTransactions();
    expect(htmTransactions).toHaveLength(112);
    expect(htmTransactions.reduce((sum, row) => sum + row.totalAmount, 0)).toBe(EXPECTED_TOTAL);
    expect(htmTransactions.every((row) => row.walletId === muniDana.id)).toBe(true);
    expect(htmTransactions.every((row) => row.receiptCode === null)).toBe(true);
    expect(htmTransactions.every((row) => row.division === "Bendahara")).toBe(true);

    const transactionIds = htmTransactions.map((row) => row.id);
    const itemRows = await db
      .select()
      .from(transactionItems)
      .where(inArray(transactionItems.transactionId, transactionIds));
    expect(itemRows).toHaveLength(112);
    expect(itemRows.every((row) => row.subtotal === 85_000)).toBe(true);
    expect(itemRows.every((row) => /^HTM (Panitia|Peserta) - /.test(row.description))).toBe(true);

    const memberIds = htmTransactions
      .map((row) => row.memberId)
      .filter((memberId): memberId is string => typeof memberId === "string");
    const htmMembers = await db.select().from(members).where(inArray(members.id, memberIds));
    expect(htmMembers).toHaveLength(112);
    expect(htmMembers.every((row) => row.htmStatus === "PAID")).toBe(true);
    expect(htmMembers.every((row) => row.htmPaidAmount === 85_000)).toBe(true);
    expect(htmMembers.every((row) => row.htmWalletId === muniDana.id)).toBe(true);
    expect(htmMembers.filter((row) => row.htmPaymentMethod === "Cash")).toHaveLength(22);
    expect(htmMembers.filter((row) => row.htmPaymentMethod === "Transfer")).toHaveLength(90);

    const csvByName = new Map(rows.map((row) => [normalizeName(row.name), row]));
    for (const transaction of htmTransactions) {
      const member = htmMembers.find((row) => row.id === transaction.memberId);
      expect(member).toBeDefined();
      const csvRow = csvByName.get(normalizeName(member!.name));
      expect(csvRow).toBeDefined();
      expect(transaction.transactionDate).toBe(csvRow!.transactionDate);
      expect(member!.htmPaymentMethod).toBe(csvRow!.paymentMethod);
    }

    const auditRows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, RECONCILE_HTM_AUDIT_ACTION));
    expect(auditRows).toHaveLength(112);
    expect(auditRows.every((row) => row.entityType === "MEMBER")).toBe(true);
  });

  it("menjalankan dua kali tidak menggandakan DEBET HTM", async () => {
    const db = getTestDb();
    const rows = await loadRows();

    const first = await writeHtmReconciliation(db, rows, {
      confirm: true,
      expectedRowCount: 112,
      expectedTotalAmount: EXPECTED_TOTAL,
    });
    expect(first.ok).toBe(true);
    expect(first.insertedCount).toBe(112);

    const second = await writeHtmReconciliation(db, rows, {
      confirm: true,
      expectedRowCount: 112,
      expectedTotalAmount: EXPECTED_TOTAL,
    });
    expect(second.ok).toBe(true);
    expect(second.insertedCount).toBe(0);
    expect(second.skippedCount).toBe(112);

    const htmTransactions = await activeHtmTransactions();
    expect(htmTransactions).toHaveLength(112);
    expect(htmTransactions.reduce((sum, row) => sum + row.totalAmount, 0)).toBe(EXPECTED_TOTAL);

    const preview = await previewHtmReconciliation(db, rows);
    expect(preview.totals.readyCount).toBe(0);
    expect(preview.totals.skippedCount).toBe(112);
    expect(preview.totals.totalAmount).toBe(EXPECTED_TOTAL);
  });

  it("satu baris gagal membatalkan seluruh batch itu dan berhenti", async () => {
    const db = getTestDb();
    const rows = (await loadRows()).slice(0, 10);
    const before = await db.select().from(transactions);

    const brokenRows = rows.map((row, index) =>
      index === 4 ? { ...row, name: "TIDAK ADA DI DATABASE" } : row,
    );

    const result = await writeHtmReconciliation(db, brokenRows, {
      confirm: true,
      expectedRowCount: 10,
      expectedTotalAmount: 850_000,
    });

    expect(result.ok).toBe(false);
    expect(result.insertedCount).toBe(0);
    expect(result.failedBatch?.batchIndex).toBe(1);
    expect(result.failedBatch?.insertedCount).toBe(0);

    const after = await db.select().from(transactions);
    expect(after).toHaveLength(before.length);

    const htmTransactions = await activeHtmTransactions();
    expect(htmTransactions).toHaveLength(0);

    const auditRows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, RECONCILE_HTM_AUDIT_ACTION));
    expect(auditRows).toHaveLength(0);
  });

  it("menolak penulisan tanpa confirm dan menolak host production", async () => {
    const db = getTestDb();
    const rows = await loadRows();

    const withoutConfirm = await writeHtmReconciliation(db, rows, { confirm: false });
    expect(withoutConfirm.ok).toBe(false);
    expect(withoutConfirm.error).toBe("CONFIRM_REQUIRED");

    expect(() =>
      assertLocalDatabaseUrl(
        "postgresql://postgres.project:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres",
      ),
    ).toThrow();
    expect(() =>
      assertLocalDatabaseUrl("postgresql://kamoe:kamoe@127.0.0.1:5433/kamoe_test"),
    ).not.toThrow();
  });
});
