import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { POST as iuranRoute } from "../app/api/members/[id]/iuran/route";
import { members, transactions } from "../lib/db/schema";
import { insertMemberDebet, iuranDescription } from "../lib/members/debet";
import { syncMemberCache } from "../lib/members/sync-cache";
import { softDeleteTransaction } from "../lib/transactions/service";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { getWallet, insertMember, jsonRequest, memberRouteContext } from "./helpers/members";

// Aturan: centang iuran mengikuti transaksi DEBET aktif. Sinkronisasi menghitung ulang centang dari transaksi.
describe("AT-21: centang iuran mengikuti transaksi DEBET aktif", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("mempertahankan rabes1Paid true saat RATEK diaktifkan pada anggota impor PAID", async () => {
    const db = getTestDb();
    const muni = await getWallet("Muni (Tunai)");
    const cookie = await validSessionCookie();

    const member = await insertMember({
      name: "Anggota Impor AT-21",
      role: "panitia",
      division: "Acara",
      source: "IMPORT",
      htmStatus: "PAID",
      htmPaidAmount: 85_000,
      htmPaidAt: "2026-11-15",
    });

    const rabes1 = await db.transaction(async (tx) =>
      insertMemberDebet(tx, {
        member,
        paymentType: "RABES_1",
        amount: 3_000,
        description: iuranDescription(member, "RABES_1"),
        walletId: muni.id,
        transactionDate: "2026-12-05",
        auditPayload: { action: "TEST_AT21_RABES_1" },
      }),
    );
    await syncMemberCache(db, member.id);

    const [beforeRatek] = await db.select().from(members).where(eq(members.id, member.id));
    expect(beforeRatek?.rabes1Paid).toBe(true);
    expect(beforeRatek?.ratekPaid).toBe(false);

    const response = await iuranRoute(
      jsonRequest(
        `http://localhost/api/members/${member.id}/iuran`,
        {
          paymentType: "RATEK",
          enabled: true,
          walletId: muni.id,
          paymentMethod: "Cash",
          transactionDate: "2026-12-12",
        },
        cookie,
      ),
      memberRouteContext(member.id),
    );
    expect(response.status).toBe(200);

    const [after] = await db.select().from(members).where(eq(members.id, member.id));
    expect(after?.rabes1Paid).toBe(true);
    expect(after?.ratekPaid).toBe(true);

    const activeRabes1 = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.memberId, member.id),
          eq(transactions.type, "DEBET"),
          eq(transactions.paymentType, "RABES_1"),
          eq(transactions.isDeleted, false),
        ),
      );
    expect(activeRabes1).toHaveLength(1);
    expect(activeRabes1[0]?.id).toBe(rabes1.id);
  });

  it("menurunkan rabes1Paid menjadi false setelah transaksi RABES_1 di-soft-delete", async () => {
    const db = getTestDb();
    const muni = await getWallet("Muni (Tunai)");

    const member = await insertMember({
      name: "Anggota Impor AT-21 Hapus",
      role: "panitia",
      division: "Acara",
      source: "IMPORT",
      htmStatus: "PAID",
      htmPaidAmount: 85_000,
      htmPaidAt: "2026-11-15",
    });

    const rabes1 = await db.transaction(async (tx) =>
      insertMemberDebet(tx, {
        member,
        paymentType: "RABES_1",
        amount: 3_000,
        description: iuranDescription(member, "RABES_1"),
        walletId: muni.id,
        transactionDate: "2026-12-05",
        auditPayload: { action: "TEST_AT21_RABES_1_DELETE" },
      }),
    );
    await syncMemberCache(db, member.id);

    const [beforeDelete] = await db.select().from(members).where(eq(members.id, member.id));
    expect(beforeDelete?.rabes1Paid).toBe(true);

    await softDeleteTransaction(db, rabes1.id);

    const [deleted] = await db.select().from(transactions).where(eq(transactions.id, rabes1.id));
    expect(deleted?.isDeleted).toBe(true);

    const [afterDelete] = await db.select().from(members).where(eq(members.id, member.id));
    expect(afterDelete?.rabes1Paid).toBe(false);
  });
});
