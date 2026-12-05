import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { POST as htmRoute } from "../app/api/members/[id]/htm/route";
import { members, transactionItems, transactions } from "../lib/db/schema";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import {
  computeKasRiil,
  getWallet,
  insertMember,
  jsonRequest,
  memberRouteContext,
  transactionAuditLogs,
} from "./helpers/members";

describe("AT-05 — pelunasan HTM parsial (PARTIAL)", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("membuat transaksi DEBET HTM dan memperbarui cache member menjadi PARTIAL", async () => {
    const db = getTestDb();
    const muni = await getWallet("Muni (Tunai)");
    const member = await insertMember({
      name: "Peserta AT-05",
      role: "peserta",
      division: null,
    });
    const cookie = await validSessionCookie();
    const kasBefore = await computeKasRiil();

    const response = await htmRoute(
      jsonRequest(
        `http://localhost/api/members/${member.id}/htm`,
        {
          mode: "PARTIAL",
          amount: 30_000,
          walletId: muni.id,
          paymentMethod: "Cash",
          transactionDate: "2026-12-10",
        },
        cookie,
      ),
      memberRouteContext(member.id),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);

    const transactionRows = await db
      .select()
      .from(transactions)
      .where(eq(transactions.memberId, member.id));
    expect(transactionRows).toHaveLength(1);

    const transaction = transactionRows[0];
    expect(transaction.type).toBe("DEBET");
    expect(transaction.memberId).toBe(member.id);
    expect(transaction.paymentType).toBe("HTM");
    expect(transaction.division).toBe("Bendahara");
    expect(transaction.totalAmount).toBe(30_000);
    expect(transaction.receiptCode).toBeNull();
    expect(transaction.isDeleted).toBe(false);
    expect(transaction.transactionDate).toBe("2026-12-10");
    expect(transaction.eventDay).toBe("Pra-Acara");
    expect(transaction.walletId).toBe(muni.id);

    const itemRows = await db
      .select()
      .from(transactionItems)
      .where(eq(transactionItems.transactionId, transaction.id));
    expect(itemRows).toHaveLength(1);
    expect(itemRows[0].description).toBe("HTM Peserta - Peserta AT-05");
    expect(itemRows[0].budgetItemId).toBeNull();
    expect(itemRows[0].subtotal).toBe(30_000);

    const [updatedMember] = await db.select().from(members).where(eq(members.id, member.id));
    expect(updatedMember.htmStatus).toBe("PARTIAL");
    expect(updatedMember.htmPaidAmount).toBe(30_000);
    expect(updatedMember.htmPaidAt).toBe("2026-12-10");

    expect(await computeKasRiil()).toBe(kasBefore + 30_000);

    const logs = await transactionAuditLogs(transaction.id);
    expect(logs.some((log) => log.entityType === "TRANSACTION" && log.action === "CREATE")).toBe(
      true,
    );
  });
});
