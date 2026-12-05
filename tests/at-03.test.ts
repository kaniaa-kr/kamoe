import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { POST as opnameRoute } from "../app/api/opname/route";
import { auditLogs, transactionItems, transactions } from "../lib/db/schema";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { jsonRequest } from "./helpers/members";
import { setWalletBalance, walletSystemBalance } from "./helpers/transactions";

describe("AT-03 — opname kas per dompet dengan selisih", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("membuat dua ADJUSTMENT terpisah dan mencatat audit sesi + transaksi", async () => {
    const db = getTestDb();
    const muni = await setWalletBalance("Muni (Tunai)", 2_000_000);
    await setWalletBalance("Muni (DANA)", 0);
    const riri = await setWalletBalance("Riri", 1_896_900);
    const cookie = await validSessionCookie();

    const response = await opnameRoute(
      jsonRequest(
        "http://localhost/api/opname",
        {
          transactionDate: "2026-12-10",
          reason: "Rekonsiliasi kas akhir kegiatan",
          wallets: {
            "Muni (Tunai)": { physicalAmount: 2_050_000, bankAmount: 0 },
            "Muni (DANA)": { physicalAmount: 0, bankAmount: 0 },
            Riri: { physicalAmount: 1_866_900, bankAmount: 0 },
          },
        },
        cookie,
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(typeof body.sessionId).toBe("string");
    expect(body.wallets["Muni (Tunai)"]).toMatchObject({
      systemBalance: 2_000_000,
      actualAmount: 2_050_000,
      difference: 50_000,
    });
    expect(body.wallets["Muni (DANA)"]).toMatchObject({
      systemBalance: 0,
      actualAmount: 0,
      difference: 0,
    });
    expect(body.wallets.Riri).toMatchObject({
      systemBalance: 1_896_900,
      actualAmount: 1_866_900,
      difference: -30_000,
    });

    const adjustmentRows = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.type, "ADJUSTMENT"), eq(transactions.isDeleted, false)));
    expect(adjustmentRows).toHaveLength(2);

    const muniAdjustment = adjustmentRows.find((row) => row.walletId === muni.id);
    const ririAdjustment = adjustmentRows.find((row) => row.walletId === riri.id);
    expect(muniAdjustment).toBeDefined();
    expect(ririAdjustment).toBeDefined();

    expect(muniAdjustment).toMatchObject({
      type: "ADJUSTMENT",
      division: "Bendahara",
      receiptCode: null,
      memberId: null,
      paymentType: null,
      totalAmount: 50_000,
      notes: "[Muni (Tunai)] Rekonsiliasi kas akhir kegiatan",
      transactionDate: "2026-12-10",
      eventDay: "Pra-Acara",
    });
    expect(ririAdjustment).toMatchObject({
      type: "ADJUSTMENT",
      division: "Bendahara",
      receiptCode: null,
      memberId: null,
      paymentType: null,
      totalAmount: -30_000,
      notes: "[Riri] Rekonsiliasi kas akhir kegiatan",
    });

    const itemRows = await db
      .select()
      .from(transactionItems)
      .where(eq(transactionItems.transactionId, muniAdjustment!.id));
    expect(itemRows).toHaveLength(1);
    expect(itemRows[0]).toMatchObject({
      budgetItemId: null,
      qty: 1,
      unit: "Penyesuaian",
      unitPrice: 50_000,
      subtotal: 50_000,
      description: "Penyesuaian Opname: [Muni (Tunai)] Rekonsiliasi kas akhir kegiatan",
    });

    const logs = await db.select().from(auditLogs).where(eq(auditLogs.source, "OPNAME"));
    const sessionLogs = logs.filter((log) => log.entityType === "OPNAME_SESSION");
    const transactionLogs = logs.filter((log) => log.entityType === "TRANSACTION");

    expect(sessionLogs).toHaveLength(1);
    expect(sessionLogs[0].entityId).toBe(body.sessionId);
    expect(sessionLogs[0].action).toBe("OPNAME");
    expect(sessionLogs[0].payload).toMatchObject({
      wallets: {
        "Muni (Tunai)": { difference: 50_000 },
        "Muni (DANA)": { difference: 0 },
        Riri: { difference: -30_000 },
      },
    });

    expect(transactionLogs).toHaveLength(2);
    expect(transactionLogs.map((log) => log.entityId).sort()).toEqual(
      [muniAdjustment!.id, ririAdjustment!.id].sort(),
    );
    expect(transactionLogs.every((log) => log.action === "CREATE")).toBe(true);

    expect(await walletSystemBalance("Muni (Tunai)")).toBe(2_050_000);
    expect(await walletSystemBalance("Muni (DANA)")).toBe(0);
    expect(await walletSystemBalance("Riri")).toBe(1_866_900);
  });

  it("menolak opname dengan selisih tanpa alasan", async () => {
    await setWalletBalance("Muni (Tunai)", 1_000_000);
    await setWalletBalance("Muni (DANA)", 0);
    await setWalletBalance("Riri", 1_000_000);
    const cookie = await validSessionCookie();

    const response = await opnameRoute(
      jsonRequest(
        "http://localhost/api/opname",
        {
          wallets: {
            "Muni (Tunai)": { physicalAmount: 1_010_000, bankAmount: 0 },
            "Muni (DANA)": { physicalAmount: 0, bankAmount: 0 },
            Riri: { physicalAmount: 1_000_000, bankAmount: 0 },
          },
        },
        cookie,
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.ok).toBe(false);

    const db = getTestDb();
    const adjustmentRows = await db
      .select()
      .from(transactions)
      .where(eq(transactions.type, "ADJUSTMENT"));
    expect(adjustmentRows).toHaveLength(0);
  });
});
