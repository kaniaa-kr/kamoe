import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { members, transactions } from "../lib/db/schema";
import { recordHtmPayment } from "../lib/members/htm";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { getWallet, insertMember } from "./helpers/members";

describe("AT-17 — tolak pembayaran HTM ulang untuk anggota PAID dari impor", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("menolak pencatatan HTM untuk anggota PAID tanpa DEBET HTM aktif dan tidak mengubah data", async () => {
    const db = getTestDb();
    const muni = await getWallet("Muni (Tunai)");
    const member = await insertMember({
      name: "Anggota Impor AT-17",
      role: "panitia",
      division: "Acara",
      htmStatus: "PAID",
      htmPaidAmount: 85_000,
      htmPaidAt: "2026-11-15",
    });

    await expect(
      recordHtmPayment(db, {
        memberId: member.id,
        mode: "PAID",
        amount: 85_000,
        walletId: muni.id,
        paymentMethod: "Cash",
        transactionDate: "2026-12-05",
      }),
    ).rejects.toMatchObject({ code: "HTM_ALREADY_PAID" });

    const [after] = await db.select().from(members).where(eq(members.id, member.id));
    expect(after.htmStatus).toBe("PAID");
    expect(after.htmPaidAmount).toBe(85_000);

    const htmTransactions = await db
      .select()
      .from(transactions)
      .where(eq(transactions.memberId, member.id));
    expect(htmTransactions.filter((row) => row.paymentType === "HTM")).toHaveLength(0);
  });
});
