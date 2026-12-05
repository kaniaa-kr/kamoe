import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { POST as transactionsRoute } from "../app/api/transactions/route";
import { DELETE, PATCH } from "../app/api/transactions/[id]/route";
import { auditLogs, transactions } from "../lib/db/schema";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { getWallet, jsonRequest } from "./helpers/members";
import {
  deleteRequest,
  insertTransactionWithItems,
  patchRequest,
  transactionRouteContext,
} from "./helpers/transactions";

describe("AT-09 — soft-delete transaksi KREDIT tanpa renumbering", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("mempertahankan nomor lama dan melanjutkan MAX + 1", async () => {
    const db = getTestDb();
    const muni = await getWallet("Muni (Tunai)");
    const cookie = await validSessionCookie();

    const { transaction: first } = await insertTransactionWithItems(
      {
        transactionDate: "2026-12-01",
        type: "KREDIT",
        division: "Konsumsi",
        receiptCode: "Nota Konsumsi 3.1",
        walletId: muni.id,
        totalAmount: 25_000,
        source: "IMPORT",
      },
      [
        {
          description: "Konsumsi lama",
          qty: 1,
          unit: "Paket",
          unitPrice: 25_000,
          subtotal: 25_000,
        },
      ],
    );

    const deleteResponse = await DELETE(
      deleteRequest(`http://localhost/api/transactions/${first.id}`, cookie),
      transactionRouteContext(first.id),
    );
    const deleteBody = await deleteResponse.json();

    expect(deleteResponse.status).toBe(200);
    expect(deleteBody.ok).toBe(true);
    expect(deleteBody.transaction.isDeleted).toBe(true);
    expect(deleteBody.transaction.receiptCode).toBe("Nota Konsumsi 3.1");

    const [deletedRow] = await db.select().from(transactions).where(eq(transactions.id, first.id));
    expect(deletedRow.isDeleted).toBe(true);
    expect(deletedRow.receiptCode).toBe("Nota Konsumsi 3.1");

    const deleteLogs = await db.select().from(auditLogs).where(eq(auditLogs.entityId, first.id));
    expect(deleteLogs.some((log) => log.action === "DELETE")).toBe(true);

    const createResponse = await transactionsRoute(
      jsonRequest(
        "http://localhost/api/transactions",
        {
          type: "KREDIT",
          transactionDate: "2026-12-02",
          division: "Konsumsi",
          walletId: muni.id,
          items: [{ description: "Konsumsi baru", qty: 1, unit: "Paket", unitPrice: 30_000 }],
        },
        cookie,
      ),
    );
    const createBody = await createResponse.json();

    expect(createResponse.status).toBe(200);
    expect(createBody.transaction.receiptCode).toBe("Nota Konsumsi 3.2");
    expect(createBody.transaction.receiptCode).not.toBe(deletedRow.receiptCode);

    const activeRows = await db
      .select()
      .from(transactions)
      .where(eq(transactions.isDeleted, false));
    expect(activeRows).toHaveLength(1);
    expect(activeRows[0].receiptCode).toBe("Nota Konsumsi 3.2");
  });

  it("menolak perubahan receipt_code dan updated_at yang basi", async () => {
    const muni = await getWallet("Muni (Tunai)");
    const cookie = await validSessionCookie();

    const createResponse = await transactionsRoute(
      jsonRequest(
        "http://localhost/api/transactions",
        {
          type: "KREDIT",
          transactionDate: "2026-12-02",
          division: "Konsumsi",
          walletId: muni.id,
          items: [{ description: "Konsumsi awal", qty: 1, unit: "Paket", unitPrice: 30_000 }],
        },
        cookie,
      ),
    );
    const created = (await createResponse.json()).transaction;
    expect(created.receiptCode).toBe("Nota Konsumsi 3.1");

    const immutableResponse = await PATCH(
      patchRequest(
        `http://localhost/api/transactions/${created.id}`,
        {
          type: "KREDIT",
          transactionDate: "2026-12-02",
          division: "Konsumsi",
          walletId: muni.id,
          updatedAt: created.updatedAt,
          receiptCode: "Nota Konsumsi 3.9",
          items: [{ description: "Konsumsi awal", qty: 1, unit: "Paket", unitPrice: 30_000 }],
        },
        cookie,
      ),
      transactionRouteContext(created.id),
    );
    expect(immutableResponse.status).toBe(409);

    const [unchanged] = await getTestDb()
      .select()
      .from(transactions)
      .where(eq(transactions.id, created.id));
    expect(unchanged.receiptCode).toBe("Nota Konsumsi 3.1");

    const staleResponse = await PATCH(
      patchRequest(
        `http://localhost/api/transactions/${created.id}`,
        {
          type: "KREDIT",
          transactionDate: "2026-12-02",
          division: "Konsumsi",
          walletId: muni.id,
          updatedAt: "2000-01-01T00:00:00.000Z",
          notes: "Edit basi",
          items: [{ description: "Konsumsi awal", qty: 1, unit: "Paket", unitPrice: 30_000 }],
        },
        cookie,
      ),
      transactionRouteContext(created.id),
    );
    expect(staleResponse.status).toBe(409);
  });

  it("tidak men-generate kode untuk KREDIT impor ber-receipt_code NULL saat diedit", async () => {
    const muni = await getWallet("Muni (Tunai)");
    const cookie = await validSessionCookie();
    const { transaction: imported } = await insertTransactionWithItems(
      {
        transactionDate: "2026-12-01",
        type: "KREDIT",
        division: "Konsumsi",
        receiptCode: null,
        walletId: muni.id,
        totalAmount: 15_000,
        source: "IMPORT",
      },
      [
        {
          description: "Impor tanpa nota",
          qty: 1,
          unit: "Paket",
          unitPrice: 15_000,
          subtotal: 15_000,
        },
      ],
    );

    const response = await PATCH(
      patchRequest(
        `http://localhost/api/transactions/${imported.id}`,
        {
          type: "KREDIT",
          transactionDate: "2026-12-01",
          division: "Konsumsi",
          walletId: muni.id,
          updatedAt: imported.updatedAt,
          notes: "Catatan diperbarui",
          items: [
            {
              description: "Impor tanpa nota",
              qty: 1,
              unit: "Paket",
              unitPrice: 15_000,
            },
          ],
        },
        cookie,
      ),
      transactionRouteContext(imported.id),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.transaction.receiptCode).toBeNull();
    expect(body.transaction.notes).toBe("Catatan diperbarui");

    const manualResponse = await PATCH(
      patchRequest(
        `http://localhost/api/transactions/${imported.id}`,
        {
          type: "KREDIT",
          transactionDate: "2026-12-01",
          division: "Konsumsi",
          walletId: muni.id,
          updatedAt: body.transaction.updatedAt,
          manualReceiptCode: true,
          receiptCode: "Nota Konsumsi 3.50",
          items: [
            {
              description: "Impor tanpa nota",
              qty: 1,
              unit: "Paket",
              unitPrice: 15_000,
            },
          ],
        },
        cookie,
      ),
      transactionRouteContext(imported.id),
    );
    const manualBody = await manualResponse.json();
    expect(manualResponse.status).toBe(200);
    expect(manualBody.transaction.receiptCode).toBe("Nota Konsumsi 3.50");
  });
});
