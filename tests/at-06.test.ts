import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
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
} from "./helpers/members";

describe("AT-06 — pelunasan sisa HTM menjadi PAID", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("menghitung ulang cache dari seluruh transaksi HTM aktif dan menetapkan PAID", async () => {
    const db = getTestDb();
    const muni = await getWallet("Muni (Tunai)");
    const riri = await getWallet("Riri");
    const member = await insertMember({
      name: "Peserta AT-06",
      role: "peserta",
      division: null,
      htmStatus: "UNPAID",
      htmPaidAmount: 0,
      htmPaidAt: null,
    });

    const [firstPayment] = await db
      .insert(transactions)
      .values({
        transactionDate: "2026-12-10",
        eventDay: "Pra-Acara",
        type: "DEBET",
        division: "Bendahara",
        memberId: member.id,
        paymentType: "HTM",
        receiptCode: null,
        walletId: muni.id,
        totalAmount: 30_000,
        source: "MANUAL",
      })
      .returning();
    await db.insert(transactionItems).values({
      transactionId: firstPayment.id,
      description: "HTM Peserta - Peserta AT-06",
      qty: 1,
      unit: "Orang",
      unitPrice: 30_000,
      subtotal: 30_000,
    });

    const cookie = await validSessionCookie();
    const kasBefore = await computeKasRiil();

    const response = await htmRoute(
      jsonRequest(
        `http://localhost/api/members/${member.id}/htm`,
        {
          mode: "PAID",
          amount: 55_000,
          walletId: riri.id,
          paymentMethod: "Transfer",
          transactionDate: "2026-12-12",
        },
        cookie,
      ),
      memberRouteContext(member.id),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);

    const paymentRows = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.memberId, member.id),
          eq(transactions.type, "DEBET"),
          eq(transactions.paymentType, "HTM"),
          eq(transactions.isDeleted, false),
        ),
      );
    expect(paymentRows).toHaveLength(2);
    expect(paymentRows.reduce((sum, row) => sum + row.totalAmount, 0)).toBe(85_000);

    const [updatedMember] = await db.select().from(members).where(eq(members.id, member.id));
    expect(updatedMember.htmStatus).toBe("PAID");
    expect(updatedMember.htmPaidAmount).toBe(85_000);
    expect(updatedMember.htmPaidAt).toBe("2026-12-12");
    expect(updatedMember.htmPaymentMethod).toBe("Transfer");
    expect(updatedMember.htmWalletId).toBe(riri.id);

    expect(await computeKasRiil()).toBe(kasBefore + 55_000);
  });

  it("menolak nominal yang melebihi sisa kekurangan HTM", async () => {
    const db = getTestDb();
    const muni = await getWallet("Muni (Tunai)");
    const member = await insertMember({ name: "Peserta AT-06 Batas", role: "peserta" });
    const cookie = await validSessionCookie();

    const response = await htmRoute(
      jsonRequest(
        `http://localhost/api/members/${member.id}/htm`,
        {
          mode: "PAID",
          amount: 100_000,
          walletId: muni.id,
          paymentMethod: "Cash",
          transactionDate: "2026-12-12",
        },
        cookie,
      ),
      memberRouteContext(member.id),
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toBe("INVALID_AMOUNT");

    const rows = await db.select().from(transactions).where(eq(transactions.memberId, member.id));
    expect(rows).toHaveLength(0);
  });
});
