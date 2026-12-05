import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { POST as importRoute } from "../app/api/import/route";
import { POST as htmRoute } from "../app/api/members/[id]/htm/route";
import { POST as iuranRoute } from "../app/api/members/[id]/iuran/route";
import { auditLogs, budgetItems, members, transactionItems, transactions } from "../lib/db/schema";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { FIXTURE_PATH } from "./helpers/fixture";
import { buildImportRequest } from "./helpers/import-request";
import { getWallet, jsonRequest, memberRouteContext } from "./helpers/members";

async function snapshot() {
  const db = getTestDb();
  const [memberRows, budgetRows, transactionRows, itemRows] = await Promise.all([
    db.select().from(members),
    db.select().from(budgetItems),
    db.select().from(transactions),
    db.select().from(transactionItems),
  ]);
  return {
    members: memberRows.length,
    budgetItems: budgetRows.length,
    transactions: transactionRows.length,
    items: itemRows.length,
    transactionTotal: transactionRows.reduce((sum, row) => sum + row.totalAmount, 0),
  };
}

describe("AT-15 — impor ulang diblokir 409 oleh DEBET manual (HTM & iuran rapat)", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  async function importInitial(cookie: string) {
    const res = await importRoute(
      await buildImportRequest({
        filePath: FIXTURE_PATH,
        initialBalanceMuni: 2_051_400,
        initialBalanceMuniDana: 0,
        initialBalanceRiri: 0,
        cookie,
      }),
    );
    expect(res.status).toBe(200);
  }

  it("memblokir impor ulang dengan 409 jika ada DEBET manual HTM tertaut anggota impor", async () => {
    const cookie = await validSessionCookie();
    await importInitial(cookie);

    const db = getTestDb();
    const muniTunai = await getWallet("Muni (Tunai)");
    const [unpaidMember] = await db
      .select()
      .from(members)
      .where(and(eq(members.source, "IMPORT"), eq(members.htmStatus, "UNPAID")))
      .limit(1);
    expect(unpaidMember).toBeDefined();

    const htmRes = await htmRoute(
      jsonRequest(
        `http://localhost/api/members/${unpaidMember.id}/htm`,
        {
          mode: "PARTIAL",
          amount: 30_000,
          walletId: muniTunai.id,
          paymentMethod: "Cash",
          transactionDate: "2026-12-10",
        },
        cookie,
      ),
      memberRouteContext(unpaidMember.id),
    );
    expect(htmRes.status).toBe(200);
    const htmTx = (await htmRes.json()).transaction;

    const before = await snapshot();
    const reimportRes = await importRoute(
      await buildImportRequest({
        filePath: FIXTURE_PATH,
        initialBalanceMuni: 2_051_400,
        initialBalanceMuniDana: 0,
        initialBalanceRiri: 0,
        cookie,
      }),
    );
    const body = await reimportRes.json();

    expect(reimportRes.status).toBe(409);
    expect(body.error).toBe("IMPORT_CONFLICT");
    expect(body.conflicts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: htmTx.id,
          tanggal: "2026-12-10",
          jumlah: 30_000,
        }),
      ]),
    );
    expect(typeof body.conflicts[0].deskripsi).toBe("string");
    expect(body.conflicts[0].deskripsi.length).toBeGreaterThan(0);

    expect(await snapshot()).toEqual(before);

    const conflictLogs = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityType, "IMPORT_BATCH"), eq(auditLogs.action, "CONFLICT")));
    expect(conflictLogs).toHaveLength(1);
    expect(conflictLogs[0].source).toBe("IMPORT");
  });

  it("memblokir impor ulang dengan 409 jika ada DEBET manual iuran rapat tertaut anggota impor", async () => {
    const cookie = await validSessionCookie();
    await importInitial(cookie);

    const db = getTestDb();
    const muniTunai = await getWallet("Muni (Tunai)");
    const [unpaidPanitia] = await db
      .select()
      .from(members)
      .where(
        and(
          eq(members.source, "IMPORT"),
          eq(members.role, "panitia"),
          eq(members.rabes1Paid, false),
        ),
      )
      .limit(1);
    expect(unpaidPanitia).toBeDefined();

    const iuranRes = await iuranRoute(
      jsonRequest(
        `http://localhost/api/members/${unpaidPanitia.id}/iuran`,
        {
          paymentType: "RABES_1",
          enabled: true,
          walletId: muniTunai.id,
          paymentMethod: "Cash",
          transactionDate: "2026-12-10",
        },
        cookie,
      ),
      memberRouteContext(unpaidPanitia.id),
    );
    expect(iuranRes.status).toBe(200);
    const iuranTx = (await iuranRes.json()).transaction;

    const before = await snapshot();
    const reimportRes = await importRoute(
      await buildImportRequest({
        filePath: FIXTURE_PATH,
        initialBalanceMuni: 2_051_400,
        initialBalanceMuniDana: 0,
        initialBalanceRiri: 0,
        cookie,
      }),
    );
    const body = await reimportRes.json();

    expect(reimportRes.status).toBe(409);
    expect(body.error).toBe("IMPORT_CONFLICT");
    expect(body.conflicts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: iuranTx.id,
          tanggal: "2026-12-10",
          jumlah: 3_000,
        }),
      ]),
    );
    expect(typeof body.conflicts[0].deskripsi).toBe("string");

    expect(await snapshot()).toEqual(before);

    const conflictLogs = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityType, "IMPORT_BATCH"), eq(auditLogs.action, "CONFLICT")));
    expect(conflictLogs).toHaveLength(1);
    expect(conflictLogs[0].source).toBe("IMPORT");
  });
});
