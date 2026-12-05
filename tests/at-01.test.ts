import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { POST as importRoute } from "../app/api/import/route";
import { DIVISIONS } from "../lib/constants";
import {
  appSettings,
  budgetItems,
  members,
  transactionItems,
  transactions,
  wallets,
} from "../lib/db/schema";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { FIXTURE_PATH, assertFixtureIntegrity } from "./helpers/fixture";
import { buildImportRequest } from "./helpers/import-request";

describe("AT-01 — impor file Excel kanonik", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("memigrasikan seluruh sheet dengan angka dan grouping yang benar", async () => {
    await assertFixtureIntegrity();
    const cookie = await validSessionCookie();
    const request = await buildImportRequest({
      filePath: FIXTURE_PATH,
      initialBalanceMuni: 2_051_400,
      initialBalanceRiri: 0,
      cookie,
    });

    const response = await importRoute(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.summary).toMatchObject({
      members: { panitia: 56, peserta: 86 },
      budgetItems: { count: 41, totalBudget: 2_599_800 },
      wallets: { muniInitialBalance: 2_051_400, ririInitialBalance: 0 },
      transactions: {
        debetCount: 2,
        debetTotal: 7_100_000,
        kreditHeaderCount: 11,
        kreditItemCount: 13,
        kreditTotal: 5_254_500,
      },
      kasRiil: 3_896_900,
      duplicateReceiptCodes: 0,
    });
    expect(body.summary.budgetItems.divisions).toHaveLength(8);
    expect(body.summary.budgetItems.divisions).toEqual([...DIVISIONS]);

    const db = getTestDb();
    const memberRows = await db.select().from(members);
    const budgetRows = await db.select().from(budgetItems);
    const transactionRows = await db.select().from(transactions);
    const itemRows = await db.select().from(transactionItems);
    const walletRows = await db.select().from(wallets);
    const settingRows = await db.select().from(appSettings);

    expect(memberRows.filter((row) => row.role === "panitia")).toHaveLength(56);
    expect(memberRows.filter((row) => row.role === "peserta")).toHaveLength(86);
    expect(memberRows.every((row) => row.source === "IMPORT")).toBe(true);

    const batchIds = new Set(memberRows.map((row) => row.importBatchId));
    expect(batchIds.size).toBe(1);
    expect(batchIds.has(body.summary.importBatchId)).toBe(true);
    expect(transactionRows.every((row) => row.importBatchId === body.summary.importBatchId)).toBe(
      true,
    );
    expect(budgetRows.every((row) => row.importBatchId === body.summary.importBatchId)).toBe(true);

    expect(budgetRows).toHaveLength(41);
    expect(budgetRows.reduce((sum, row) => sum + row.totalBudget, 0)).toBe(2_599_800);
    expect(new Set(budgetRows.map((row) => row.division)).size).toBe(6);
    expect(budgetRows.every((row) => DIVISIONS.includes(row.division as never))).toBe(true);

    const muni = walletRows.find((row) => row.holderName === "Muni (Tunai)");
    const muniDana = walletRows.find((row) => row.holderName === "Muni (DANA)");
    const riri = walletRows.find((row) => row.holderName === "Riri");
    expect(walletRows).toHaveLength(3);
    expect(muni?.initialBalance).toBe(2_051_400);
    expect(muni?.isActive).toBe(true);
    expect(muniDana?.initialBalance).toBe(0);
    expect(muniDana?.channel).toBe("DANA");
    expect(muniDana?.isActive).toBe(true);
    expect(riri?.initialBalance).toBe(0);
    expect(riri?.isActive).toBe(true);
    expect(walletRows.reduce((sum, row) => sum + row.initialBalance, 0)).toBe(2_051_400);

    const debet = transactionRows.filter((row) => row.type === "DEBET");
    const kredit = transactionRows.filter((row) => row.type === "KREDIT");
    expect(debet).toHaveLength(2);
    expect(debet.reduce((sum, row) => sum + row.totalAmount, 0)).toBe(7_100_000);
    expect(kredit).toHaveLength(11);
    expect(kredit.reduce((sum, row) => sum + row.totalAmount, 0)).toBe(5_254_500);
    expect(itemRows).toHaveLength(15);

    const kreditIds = new Set(kredit.map((row) => row.id));
    const kreditItemRows = itemRows.filter((row) => kreditIds.has(row.transactionId));
    expect(kreditItemRows).toHaveLength(13);
    expect(kreditItemRows.reduce((sum, row) => sum + row.subtotal, 0)).toBe(5_254_500);

    const receiptCodes = kredit
      .map((row) => row.receiptCode)
      .filter((code): code is string => code !== null);
    expect(receiptCodes).toHaveLength(6);
    expect(new Set(receiptCodes).size).toBe(receiptCodes.length);
    expect(debet.every((row) => row.receiptCode === null)).toBe(true);
    expect(debet.every((row) => row.division === "Bendahara")).toBe(true);

    expect(transactionRows.every((row) => row.source === "IMPORT")).toBe(true);
    expect(transactionRows.every((row) => row.isDeleted === false)).toBe(true);
    expect(transactionRows.every((row) => row.eventDay !== "Hari 4")).toBe(true);
    expect(transactionRows.every((row) => row.eventDay === "Pra-Acara")).toBe(true);

    const paidMembers = memberRows.filter((row) => row.htmStatus === "PAID");
    const partialMembers = memberRows.filter((row) => row.htmStatus === "PARTIAL");
    const pendingMembers = memberRows.filter((row) => row.htmStatus === "PENDING_VERIFICATION");
    const unpaidMembers = memberRows.filter((row) => row.htmStatus === "UNPAID");
    expect(paidMembers).toHaveLength(80);
    expect(partialMembers).toHaveLength(0);
    expect(pendingMembers).toHaveLength(1);
    expect(unpaidMembers).toHaveLength(61);
    expect(memberRows.reduce((sum, row) => sum + row.htmPaidAmount, 0)).toBe(6_800_000);
    expect(pendingMembers[0]?.htmReceiptNote).toBeTruthy();

    expect(memberRows.filter((row) => row.rabes1Paid)).toHaveLength(43);
    expect(memberRows.filter((row) => row.rabes2Paid)).toHaveLength(33);
    expect(memberRows.filter((row) => row.ratekPaid)).toHaveLength(29);

    expect(settingRows.find((row) => row.key === "htm_amount")?.value).toBe("85000");
    expect(settingRows.find((row) => row.key === "iuran_amount")?.value).toBe("3000");
    expect(settingRows.find((row) => row.key === "active_phase_code")?.value).toBe("3");
  });
});
