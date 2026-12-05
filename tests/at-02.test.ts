import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { POST as importRoute } from "../app/api/import/route";
import { budgetItems, members, transactionItems, transactions, wallets } from "../lib/db/schema";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { FIXTURE_PATH } from "./helpers/fixture";
import { buildImportRequest } from "./helpers/import-request";

async function snapshot() {
  const db = getTestDb();
  const [memberRows, budgetRows, transactionRows, itemRows, walletRows] = await Promise.all([
    db.select().from(members),
    db.select().from(budgetItems),
    db.select().from(transactions),
    db.select().from(transactionItems),
    db.select().from(wallets),
  ]);
  return {
    members: memberRows.length,
    budgetItems: budgetRows.length,
    transactions: transactionRows.length,
    items: itemRows.length,
    wallets: walletRows.length,
    transactionTotal: transactionRows.reduce((sum, row) => sum + row.totalAmount, 0),
  };
}

describe("AT-02 — impor ulang dengan transaksi MANUAL tertaut pagu", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("menolak impor ulang dengan 409 dan tidak mengubah data lama", async () => {
    const cookie = await validSessionCookie();
    const firstRequest = await buildImportRequest({
      filePath: FIXTURE_PATH,
      initialBalanceMuni: 2_051_400,
      initialBalanceRiri: 0,
      cookie,
    });
    const firstResponse = await importRoute(firstRequest);
    expect(firstResponse.status).toBe(200);

    const db = getTestDb();
    const [budgetItem] = await db.select().from(budgetItems).limit(1);
    const [muni] = await db
      .select()
      .from(wallets)
      .where(eq(wallets.holderName, "Muni (Tunai)"))
      .limit(1);
    expect(budgetItem).toBeDefined();
    expect(muni).toBeDefined();

    const [manualTransaction] = await db
      .insert(transactions)
      .values({
        transactionDate: "2026-12-05",
        eventDay: "Pra-Acara",
        type: "KREDIT",
        division: budgetItem.division,
        walletId: muni.id,
        totalAmount: 10_000,
        receiptCode: "Nota Uji Manual 3.999",
        notes: "Transaksi manual untuk AT-02",
        source: "MANUAL",
      })
      .returning();
    await db.insert(transactionItems).values({
      transactionId: manualTransaction.id,
      budgetItemId: budgetItem.id,
      description: "Item manual AT-02",
      qty: 1,
      unit: "Buah",
      unitPrice: 10_000,
      subtotal: 10_000,
    });

    const before = await snapshot();
    const secondRequest = await buildImportRequest({
      filePath: FIXTURE_PATH,
      initialBalanceMuni: 2_051_400,
      initialBalanceRiri: 0,
      cookie,
    });
    const secondResponse = await importRoute(secondRequest);
    const body = await secondResponse.json();

    expect(secondResponse.status).toBe(409);
    expect(body.error).toBe("IMPORT_CONFLICT");
    expect(body.conflicts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: manualTransaction.id,
          receiptCode: "Nota Uji Manual 3.999",
        }),
      ]),
    );

    const after = await snapshot();
    expect(after).toEqual(before);

    const [manualAfter] = await db
      .select()
      .from(transactions)
      .where(eq(transactions.id, manualTransaction.id));
    expect(manualAfter.isDeleted).toBe(false);
    expect(manualAfter.receiptCode).toBe("Nota Uji Manual 3.999");
  });
});
