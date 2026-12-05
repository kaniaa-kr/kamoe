import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { POST as iuranRoute } from "../app/api/members/[id]/iuran/route";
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

describe("AT-07 — toggle iuran rapat (RABES_1)", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("mengaktifkan toggle dengan transaksi DEBET sebesar iuran_amount", async () => {
    const db = getTestDb();
    const muni = await getWallet("Muni (Tunai)");
    const member = await insertMember({
      name: "Panitia AT-07",
      role: "panitia",
      division: "Acara",
      rabes1Paid: false,
    });
    const cookie = await validSessionCookie();
    const kasBefore = await computeKasRiil();

    const response = await iuranRoute(
      jsonRequest(
        `http://localhost/api/members/${member.id}/iuran`,
        {
          paymentType: "RABES_1",
          enabled: true,
          walletId: muni.id,
          paymentMethod: "Cash",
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
          eq(transactions.paymentType, "RABES_1"),
          eq(transactions.isDeleted, false),
        ),
      );
    expect(paymentRows).toHaveLength(1);

    const payment = paymentRows[0];
    expect(payment.type).toBe("DEBET");
    expect(payment.division).toBe("Bendahara");
    expect(payment.totalAmount).toBe(3_000);
    expect(payment.receiptCode).toBeNull();
    expect(payment.transactionDate).toBe("2026-12-12");
    expect(payment.eventDay).toBe("Hari 1");

    const itemRows = await db
      .select()
      .from(transactionItems)
      .where(eq(transactionItems.transactionId, payment.id));
    expect(itemRows).toHaveLength(1);
    expect(itemRows[0].description).toBe("Iuran RABES_1 - Panitia AT-07");
    expect(itemRows[0].subtotal).toBe(3_000);

    const [updatedMember] = await db.select().from(members).where(eq(members.id, member.id));
    expect(updatedMember.rabes1Paid).toBe(true);
    expect(updatedMember.rabes2Paid).toBe(false);
    expect(updatedMember.ratekPaid).toBe(false);
    expect(await computeKasRiil()).toBe(kasBefore + 3_000);

    const logs = await transactionAuditLogs(payment.id);
    expect(logs.some((log) => log.action === "CREATE")).toBe(true);
  });

  it("menonaktifkan toggle melakukan soft-delete dan mengembalikan cache", async () => {
    const db = getTestDb();
    const muni = await getWallet("Muni (Tunai)");
    const member = await insertMember({
      name: "Panitia AT-07 Nonaktif",
      role: "panitia",
      division: "Konsumsi",
      rabes1Paid: true,
    });
    const cookie = await validSessionCookie();

    const [existing] = await db
      .insert(transactions)
      .values({
        transactionDate: "2026-12-12",
        eventDay: "Hari 1",
        type: "DEBET",
        division: "Bendahara",
        memberId: member.id,
        paymentType: "RABES_1",
        receiptCode: null,
        walletId: muni.id,
        totalAmount: 3_000,
        source: "MANUAL",
      })
      .returning();
    await db.insert(transactionItems).values({
      transactionId: existing.id,
      description: "Iuran RABES_1 - Panitia AT-07 Nonaktif",
      qty: 1,
      unit: "Orang",
      unitPrice: 3_000,
      subtotal: 3_000,
    });

    const response = await iuranRoute(
      jsonRequest(
        `http://localhost/api/members/${member.id}/iuran`,
        { paymentType: "RABES_1", enabled: false },
        cookie,
      ),
      memberRouteContext(member.id),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);

    const [softDeleted] = await db
      .select()
      .from(transactions)
      .where(eq(transactions.id, existing.id));
    expect(softDeleted.isDeleted).toBe(true);

    const activeRows = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.memberId, member.id),
          eq(transactions.paymentType, "RABES_1"),
          eq(transactions.isDeleted, false),
        ),
      );
    expect(activeRows).toHaveLength(0);

    const [updatedMember] = await db.select().from(members).where(eq(members.id, member.id));
    expect(updatedMember.rabes1Paid).toBe(false);

    const logs = await transactionAuditLogs(existing.id);
    expect(logs.some((log) => log.action === "DELETE")).toBe(true);
  });
});
