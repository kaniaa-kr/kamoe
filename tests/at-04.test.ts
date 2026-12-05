import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { POST as transactionsRoute } from "../app/api/transactions/route";
import { transactionItems, transactions } from "../lib/db/schema";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { computeKasRiil, getWallet, jsonRequest } from "./helpers/members";
import { insertBudgetItem, insertTransactionWithItems } from "./helpers/transactions";

describe("AT-04 — transaksi KREDIT multi-item & retry kuitansi", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  async function seedExistingNota() {
    const muni = await getWallet("Muni (Tunai)");
    await insertTransactionWithItems(
      {
        transactionDate: "2026-12-01",
        type: "KREDIT",
        division: "Konsumsi",
        receiptCode: "Nota Konsumsi 3.5",
        walletId: muni.id,
        totalAmount: 10_000,
        source: "IMPORT",
      },
      [
        {
          description: "Nota lama",
          qty: 1,
          unit: "Buah",
          unitPrice: 10_000,
          subtotal: 10_000,
        },
      ],
    );

    // Kode bentrok disimpan pada bidang lain sehingga MAX nomor Konsumsi tetap 5,
    // tetapi percobaan pertama pembangkitan kode tetap menabrak UNIQUE constraint.
    await insertTransactionWithItems(
      {
        transactionDate: "2026-12-01",
        type: "KREDIT",
        division: "Acara",
        receiptCode: "Nota Konsumsi 3.6",
        walletId: muni.id,
        totalAmount: 1_000,
        source: "IMPORT",
      },
      [
        {
          description: "Kode bentrok lintas bidang",
          qty: 1,
          unit: "Buah",
          unitPrice: 1_000,
          subtotal: 1_000,
        },
      ],
    );
    return muni;
  }

  it("menyimpan 1 header + 2 item, retry bentrok, dan memotong sisa pagu", async () => {
    const muni = await seedExistingNota();
    const budget = await insertBudgetItem({
      division: "Konsumsi",
      itemName: "Konsumsi Rapat",
      totalBudget: 500_000,
      unitPrice: 500_000,
    });
    const cookie = await validSessionCookie();
    const kasBefore = await computeKasRiil();

    const response = await transactionsRoute(
      jsonRequest(
        "http://localhost/api/transactions",
        {
          type: "KREDIT",
          transactionDate: "2026-12-10",
          division: "Konsumsi",
          walletId: muni.id,
          notes: "Belanja konsumsi rapat",
          items: [
            {
              description: "Makan siang",
              qty: 1,
              unit: "Porsi",
              unitPrice: 100_000,
              budgetItemId: budget.id,
            },
            {
              description: "Air mineral",
              qty: 2,
              unit: "Dus",
              unitPrice: 25_000,
              budgetItemId: budget.id,
            },
          ],
        },
        cookie,
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.receiptAttempts).toBe(2);
    expect(body.transaction).toMatchObject({
      type: "KREDIT",
      division: "Konsumsi",
      receiptCode: "Nota Konsumsi 3.7",
      totalAmount: 150_000,
      source: "MANUAL",
      eventDay: "Pra-Acara",
    });
    expect(body.items).toHaveLength(2);
    expect(body.items.map((item: { subtotal: number }) => item.subtotal)).toEqual([
      100_000, 50_000,
    ]);

    const db = getTestDb();
    const headerRows = await db
      .select()
      .from(transactions)
      .where(eq(transactions.id, body.transaction.id));
    expect(headerRows).toHaveLength(1);
    expect(headerRows[0].totalAmount).toBe(150_000);

    const itemRows = await db
      .select()
      .from(transactionItems)
      .where(eq(transactionItems.transactionId, body.transaction.id));
    expect(itemRows).toHaveLength(2);
    expect(itemRows.reduce((sum, item) => sum + item.subtotal, 0)).toBe(150_000);

    const realizationRows = await db
      .select()
      .from(transactionItems)
      .where(
        and(
          eq(transactionItems.budgetItemId, budget.id),
          eq(transactionItems.transactionId, body.transaction.id),
        ),
      );
    const realization = realizationRows.reduce((sum, item) => sum + item.subtotal, 0);
    expect(realization).toBe(150_000);
    expect(budget.totalBudget - realization).toBe(350_000);
    expect(await computeKasRiil()).toBe(kasBefore - 150_000);
  });

  it("mendukung toggle nomor nota manual dan DEBET multi-item", async () => {
    const muni = await getWallet("Muni (Tunai)");
    const cookie = await validSessionCookie();

    const manualResponse = await transactionsRoute(
      jsonRequest(
        "http://localhost/api/transactions",
        {
          type: "KREDIT",
          transactionDate: "2026-12-11",
          division: "Perlengkapan",
          walletId: muni.id,
          manualReceiptCode: true,
          receiptCode: "Nota Perlengkapan Manual 3.99",
          items: [
            {
              description: "Sewa tenda",
              qty: 1,
              unit: "Unit",
              unitPrice: 200_000,
            },
          ],
        },
        cookie,
      ),
    );
    const manualBody = await manualResponse.json();
    expect(manualResponse.status).toBe(200);
    expect(manualBody.transaction.receiptCode).toBe("Nota Perlengkapan Manual 3.99");

    const debetResponse = await transactionsRoute(
      jsonRequest(
        "http://localhost/api/transactions",
        {
          type: "DEBET",
          transactionDate: "2026-12-11",
          division: "Acara",
          walletId: muni.id,
          items: [
            { description: "Dana fakultas", qty: 1, unit: "Paket", unitPrice: 500_000 },
            { description: "Donasi alumni", qty: 1, unit: "Paket", unitPrice: 250_000 },
          ],
        },
        cookie,
      ),
    );
    const debetBody = await debetResponse.json();

    expect(debetResponse.status).toBe(200);
    expect(debetBody.transaction).toMatchObject({
      type: "DEBET",
      division: "Bendahara",
      receiptCode: null,
      totalAmount: 750_000,
    });
    expect(debetBody.items).toHaveLength(2);
  });

  it("menolak qty tidak positif, unit_price negatif, dan bidang tidak valid", async () => {
    const muni = await getWallet("Muni (Tunai)");
    const cookie = await validSessionCookie();
    const base = {
      type: "KREDIT",
      transactionDate: "2026-12-10",
      division: "Konsumsi",
      walletId: muni.id,
    };

    const zeroQty = await transactionsRoute(
      jsonRequest(
        "http://localhost/api/transactions",
        {
          ...base,
          items: [{ description: "Nol", qty: 0, unit: "Buah", unitPrice: 10_000 }],
        },
        cookie,
      ),
    );
    expect(zeroQty.status).toBe(400);

    const negativePrice = await transactionsRoute(
      jsonRequest(
        "http://localhost/api/transactions",
        {
          ...base,
          items: [{ description: "Negatif", qty: 1, unit: "Buah", unitPrice: -1 }],
        },
        cookie,
      ),
    );
    expect(negativePrice.status).toBe(400);

    const invalidDivision = await transactionsRoute(
      jsonRequest(
        "http://localhost/api/transactions",
        {
          ...base,
          division: "Bidang Tidak Ada",
          items: [{ description: "Valid", qty: 1, unit: "Buah", unitPrice: 10_000 }],
        },
        cookie,
      ),
    );
    expect(invalidDivision.status).toBe(400);

    const db = getTestDb();
    const rows = await db.select().from(transactions);
    expect(rows).toHaveLength(0);
  });
});
