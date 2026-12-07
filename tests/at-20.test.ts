import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { and, eq, sql } from "drizzle-orm";
import { POST as excludedHtmRoute } from "../app/api/members/[id]/excluded-htm/route";
import { filterMembersByStatus } from "../app/members/members-client";
import { auditLogs, members, transactions } from "../lib/db/schema";
import { canToggleHtmExclusion, isHtmUnpaid } from "../lib/members/excluded";
import { buildArrearsReminder } from "../lib/members/reminder";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { getWallet, insertMember, jsonRequest, memberRouteContext } from "./helpers/members";

function postExcluded(memberId: string, excluded: boolean, cookie: string) {
  return excludedHtmRoute(
    jsonRequest(`http://localhost/api/members/${memberId}/excluded-htm`, { excluded }, cookie),
    memberRouteContext(memberId),
  );
}

describe("AT-20 — penanda tidak wajib HTM", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("menyediakan kolom excluded_from_htm dari migrasi database kosong", async () => {
    const db = getTestDb();
    const rows = await db.execute<{
      data_type: string;
      is_nullable: string;
      column_default: string | null;
    }>(
      sql`select data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' and table_name = 'members' and column_name = 'excluded_from_htm'`,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.data_type).toBe("boolean");
    expect(rows[0]?.is_nullable).toBe("NO");
    expect(rows[0]?.column_default).toContain("false");
  });

  it("menagih iuran panitia excluded tanpa menagih HTM", async () => {
    const excludedDenganIuran = await insertMember({
      name: "Grey",
      role: "panitia",
      htmStatus: "UNPAID",
      htmPaidAmount: 0,
      excludedFromHtm: true,
      rabes1Paid: false,
      rabes2Paid: true,
      ratekPaid: true,
    });
    const excludedLunas = await insertMember({
      name: "Zulaikha Tidak Wajib",
      role: "peserta",
      htmStatus: "UNPAID",
      htmPaidAmount: 0,
      excludedFromHtm: true,
      rabes1Paid: true,
      rabes2Paid: true,
      ratekPaid: true,
    });
    const billed = await insertMember({
      name: "Budi Wajib",
      role: "peserta",
      htmStatus: "UNPAID",
      htmPaidAmount: 0,
      excludedFromHtm: false,
      rabes1Paid: true,
      rabes2Paid: true,
      ratekPaid: true,
    });

    const list = [excludedDenganIuran, excludedLunas, billed];
    const reminder = buildArrearsReminder(list, 85_000);

    expect(reminder).toBe(
      [
        "*Daftar Tunggakan Kamoe — PARTISI 2026*",
        "",
        "*Iuran Rapat Panitia (1)*",
        "1. Grey — Rabes 1",
        "",
        "*HTM Peserta (1)*",
        "1. Budi Wajib — sisa Rp 85.000",
      ].join("\n"),
    );

    const unpaid = list.filter(isHtmUnpaid).map((member) => member.name);
    expect(unpaid).toEqual(["Budi Wajib"]);
  });

  it("memisahkan filter Tidak wajib HTM dari filter Belum bayar", () => {
    const list = [
      { name: "Excluded Unpaid", htmStatus: "UNPAID", excludedFromHtm: true },
      { name: "Excluded Paid", htmStatus: "PAID", excludedFromHtm: true },
      { name: "Biasa Unpaid", htmStatus: "UNPAID", excludedFromHtm: false },
      { name: "Biasa Paid", htmStatus: "PAID", excludedFromHtm: false },
    ];

    expect(filterMembersByStatus(list, "EXCLUDED").map((member) => member.name)).toEqual([
      "Excluded Unpaid",
      "Excluded Paid",
    ]);
    expect(filterMembersByStatus(list, "UNPAID").map((member) => member.name)).toEqual([
      "Biasa Unpaid",
    ]);
  });

  it("hanya mengaktifkan tombol penanda untuk UNPAID tanpa DEBET HTM aktif", () => {
    expect(canToggleHtmExclusion({ htmStatus: "UNPAID", hasActiveHtmDebet: false })).toBe(true);
    expect(canToggleHtmExclusion({ htmStatus: "UNPAID", hasActiveHtmDebet: true })).toBe(false);
    expect(canToggleHtmExclusion({ htmStatus: "PAID", hasActiveHtmDebet: false })).toBe(false);
    expect(
      canToggleHtmExclusion({ htmStatus: "PENDING_VERIFICATION", hasActiveHtmDebet: false }),
    ).toBe(false);
  });

  it("menandai dan membatalkan penanda dalam satu aksi serta menulis audit", async () => {
    const db = getTestDb();
    const cookie = await validSessionCookie();
    const member = await insertMember({
      name: "Anggota Penanda",
      role: "peserta",
      htmStatus: "UNPAID",
      htmPaidAmount: 0,
      excludedFromHtm: false,
    });

    const setResponse = await postExcluded(member.id, true, cookie);
    const setBody = await setResponse.json();
    console.log("[AT-20] Respons SET:", JSON.stringify(setBody));

    expect(setResponse.status).toBe(200);
    expect(setBody).toMatchObject({
      ok: true,
      action: "SET_EXCLUDED_HTM",
      member: {
        id: member.id,
        htmStatus: "UNPAID",
        htmPaidAmount: 0,
        excludedFromHtm: true,
      },
    });

    const setLogs = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, member.id), eq(auditLogs.action, "SET_EXCLUDED_HTM")));
    expect(setLogs).toHaveLength(1);
    expect(setLogs[0]).toMatchObject({
      entityType: "MEMBER",
      entityId: member.id,
      source: "MANUAL",
      action: "SET_EXCLUDED_HTM",
    });
    expect(setLogs[0]?.payload).toMatchObject({
      memberName: "Anggota Penanda",
      previousExcludedFromHtm: false,
      excludedFromHtm: true,
    });

    const unsetResponse = await postExcluded(member.id, false, cookie);
    const unsetBody = await unsetResponse.json();
    console.log("[AT-20] Respons UNSET:", JSON.stringify(unsetBody));

    expect(unsetResponse.status).toBe(200);
    expect(unsetBody).toMatchObject({
      ok: true,
      action: "UNSET_EXCLUDED_HTM",
      member: {
        id: member.id,
        htmStatus: "UNPAID",
        htmPaidAmount: 0,
        excludedFromHtm: false,
      },
    });

    const unsetLogs = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, member.id), eq(auditLogs.action, "UNSET_EXCLUDED_HTM")));
    expect(unsetLogs).toHaveLength(1);
    expect(unsetLogs[0]?.payload).toMatchObject({
      memberName: "Anggota Penanda",
      previousExcludedFromHtm: true,
      excludedFromHtm: false,
    });
  });

  it("menolak 409 untuk anggota PAID dan anggota PAID dari impor", async () => {
    const db = getTestDb();
    const cookie = await validSessionCookie();
    const paidManual = await insertMember({
      name: "Lunas Manual",
      role: "peserta",
      htmStatus: "PAID",
      htmPaidAmount: 85_000,
    });
    const paidImport = await insertMember({
      name: "Lunas Impor",
      role: "peserta",
      htmStatus: "PAID",
      htmPaidAmount: 85_000,
      source: "IMPORT",
    });

    for (const member of [paidManual, paidImport]) {
      const response = await postExcluded(member.id, true, cookie);
      const body = await response.json();

      expect(response.status).toBe(409);
      expect(body).toMatchObject({
        ok: false,
        error: "MEMBER_NOT_UNPAID",
      });

      const [after] = await db.select().from(members).where(eq(members.id, member.id));
      expect(after?.excludedFromHtm).toBe(false);
      expect(after?.htmStatus).toBe("PAID");
    }

    const logs = await db.select().from(auditLogs);
    expect(logs).toHaveLength(0);
  });

  it("menolak 409 jika anggota UNPAID sudah punya DEBET HTM aktif", async () => {
    const db = getTestDb();
    const cookie = await validSessionCookie();
    const wallet = await getWallet("Muni (Tunai)");
    const member = await insertMember({
      name: "Anggota Sudah Bayar Sebagian",
      role: "peserta",
      htmStatus: "UNPAID",
      htmPaidAmount: 0,
    });

    await db.insert(transactions).values({
      transactionDate: "2026-12-05",
      type: "DEBET",
      division: "Bendahara",
      memberId: member.id,
      paymentType: "HTM",
      walletId: wallet.id,
      totalAmount: 30_000,
      source: "MANUAL",
    });

    const response = await postExcluded(member.id, true, cookie);
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toMatchObject({
      ok: false,
      error: "HAS_HTM_PAYMENT",
    });

    const [after] = await db.select().from(members).where(eq(members.id, member.id));
    expect(after?.excludedFromHtm).toBe(false);

    const logs = await db.select().from(auditLogs);
    expect(logs).toHaveLength(0);
  });
});
