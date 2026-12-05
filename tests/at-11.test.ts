import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { POST as iuranRoute } from "../app/api/members/[id]/iuran/route";
import { members, transactions } from "../lib/db/schema";
import { syncMemberCache } from "../lib/members/sync-cache";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { getWallet, insertMember, jsonRequest, memberRouteContext } from "./helpers/members";

describe("AT-11 — proteksi PENDING_VERIFICATION saat sinkronisasi cache", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("mempertahankan status PENDING_VERIFICATION meskipun htm_paid_amount = 0", async () => {
    const db = getTestDb();
    const muni = await getWallet("Muni (Tunai)");
    const member = await insertMember({
      name: "Peserta AT-11",
      role: "panitia",
      division: "Acara",
      htmStatus: "PENDING_VERIFICATION",
      htmPaidAmount: 0,
      htmPaidAt: null,
      htmReceiptNote: "bukti-transfer-suci.jpg",
    });
    const cookie = await validSessionCookie();

    const response = await iuranRoute(
      jsonRequest(
        `http://localhost/api/members/${member.id}/iuran`,
        {
          paymentType: "RABES_1",
          enabled: true,
          walletId: muni.id,
          paymentMethod: "Transfer",
          transactionDate: "2026-12-12",
        },
        cookie,
      ),
      memberRouteContext(member.id),
    );
    expect(response.status).toBe(200);

    const [afterToggle] = await db.select().from(members).where(eq(members.id, member.id));
    expect(afterToggle.htmStatus).toBe("PENDING_VERIFICATION");
    expect(afterToggle.htmPaidAmount).toBe(0);
    expect(afterToggle.htmPaidAt).toBeNull();
    expect(afterToggle.htmReceiptNote).toBe("bukti-transfer-suci.jpg");

    await syncMemberCache(db, member.id, 85_000);

    const [afterDirectSync] = await db.select().from(members).where(eq(members.id, member.id));
    expect(afterDirectSync.htmStatus).toBe("PENDING_VERIFICATION");
    expect(afterDirectSync.htmPaidAmount).toBe(0);

    const htmTransactions = await db
      .select()
      .from(transactions)
      .where(eq(transactions.memberId, member.id));
    expect(htmTransactions.filter((row) => row.paymentType === "HTM")).toHaveLength(0);
  });
});
