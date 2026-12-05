import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import ExcelJS from "exceljs";
import { eq } from "drizzle-orm";
import { GET as lpjRoute } from "../app/api/export/lpj/route";
import { POST as importRoute } from "../app/api/import/route";
import { POST as transferRoute } from "../app/api/wallet-transfers/route";
import { getDashboardData } from "../lib/dashboard/queries";
import { auditLogs, transactions, walletTransfers } from "../lib/db/schema";
import { getWalletBalances } from "../lib/wallets/balance";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { FIXTURE_PATH } from "./helpers/fixture";
import { buildImportRequest } from "./helpers/import-request";
import { computeKasRiil, getWallet, jsonRequest } from "./helpers/members";

describe("AT-12 — transfer saldo antar-kantong & validasi input", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  async function importCanonicalState(cookie: string) {
    const request = await buildImportRequest({
      filePath: FIXTURE_PATH,
      initialBalanceMuni: 2_051_400,
      initialBalanceMuniDana: 0,
      initialBalanceRiri: 0,
      cookie,
    });
    const response = await importRoute(request);
    expect(response.status).toBe(200);
  }

  it("memindahkan Rp500.000 dari Muni (Tunai) ke Muni (DANA) tanpa mengubah Kas Riil atau LPJ", async () => {
    const cookie = await validSessionCookie();
    await importCanonicalState(cookie);

    const db = getTestDb();
    const muniTunai = await getWallet("Muni (Tunai)");
    const muniDana = await getWallet("Muni (DANA)");
    const riri = await getWallet("Riri");

    expect(muniTunai.isActive).toBe(true);
    expect(muniDana.isActive).toBe(true);
    expect(riri.isActive).toBe(true);

    const balancesBefore = await getWalletBalances(db);
    expect(balancesBefore.find((w) => w.id === muniTunai.id)?.balance).toBe(3_896_900);
    expect(balancesBefore.find((w) => w.id === muniDana.id)?.balance).toBe(0);
    expect(balancesBefore.find((w) => w.id === riri.id)?.balance).toBe(0);
    expect(await computeKasRiil()).toBe(3_896_900);

    const txCountBefore = (await db.select().from(transactions)).length;

    const response = await transferRoute(
      jsonRequest(
        "http://localhost/api/wallet-transfers",
        {
          fromWalletId: muniTunai.id,
          toWalletId: muniDana.id,
          amount: 500_000,
          transferDate: "2026-12-10",
          notes: "Top up DANA dari kas tunai",
        },
        cookie,
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.transfer).toMatchObject({
      fromWalletId: muniTunai.id,
      toWalletId: muniDana.id,
      amount: 500_000,
      transferDate: "2026-12-10",
      notes: "Top up DANA dari kas tunai",
      isDeleted: false,
    });

    const transferRows = await db.select().from(walletTransfers);
    expect(transferRows).toHaveLength(1);

    const txCountAfter = (await db.select().from(transactions)).length;
    expect(txCountAfter).toBe(txCountBefore);

    const dashboard = await getDashboardData(db);
    expect(dashboard.kasRiil).toBe(3_896_900);
    expect(dashboard.wallets.find((w) => w.id === muniTunai.id)?.balance).toBe(3_396_900);
    expect(dashboard.wallets.find((w) => w.id === muniDana.id)?.balance).toBe(500_000);
    expect(dashboard.wallets.find((w) => w.id === riri.id)?.balance).toBe(0);
    expect(await computeKasRiil()).toBe(3_896_900);

    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityType, "WALLET_TRANSFER"));
    expect(logs).toHaveLength(1);
    expect(logs[0].action).toBe("CREATE");
    expect(logs[0].entityId).toBe(body.transfer.id);
    expect(logs[0].payload).toMatchObject({
      from_wallet_id: muniTunai.id,
      to_wallet_id: muniDana.id,
      amount: 500_000,
      transfer_date: "2026-12-10",
      from_balance_before: 3_896_900,
      from_balance_after: 3_396_900,
      to_balance_before: 0,
      to_balance_after: 500_000,
      actor: "BENDAHARA",
      notes: "Top up DANA dari kas tunai",
    });

    const lpjResponse = await lpjRoute(
      new Request("http://localhost/api/export/lpj", { headers: { cookie } }),
    );
    expect(lpjResponse.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      Buffer.from(await lpjResponse.arrayBuffer()) as unknown as ExcelJS.Buffer,
    );
    const transparansi = workbook.worksheets[0];
    let lastSaldo = 0;
    let foundTransferText = false;
    transparansi.eachRow((row) => {
      const uraian = String(row.getCell(3).value ?? "");
      if (uraian.includes("Top up DANA")) foundTransferText = true;
      const saldoVal = row.getCell(10).value;
      if (typeof saldoVal === "number") lastSaldo = saldoVal;
    });
    expect(foundTransferText).toBe(false);
    expect(lastSaldo).toBe(3_896_900);
  });

  it("menolak transfer dengan kantong asal sama tujuan, nominal melebihi saldo, atau nominal invalid", async () => {
    const cookie = await validSessionCookie();
    await importCanonicalState(cookie);

    const db = getTestDb();
    const muniTunai = await getWallet("Muni (Tunai)");
    const muniDana = await getWallet("Muni (DANA)");

    const sameWallet = await transferRoute(
      jsonRequest(
        "http://localhost/api/wallet-transfers",
        {
          fromWalletId: muniTunai.id,
          toWalletId: muniTunai.id,
          amount: 100_000,
          transferDate: "2026-12-10",
        },
        cookie,
      ),
    );
    expect([400, 422]).toContain(sameWallet.status);

    const overBalance = await transferRoute(
      jsonRequest(
        "http://localhost/api/wallet-transfers",
        {
          fromWalletId: muniTunai.id,
          toWalletId: muniDana.id,
          amount: 4_000_000,
          transferDate: "2026-12-10",
        },
        cookie,
      ),
    );
    expect([400, 422]).toContain(overBalance.status);

    const zeroAmount = await transferRoute(
      jsonRequest(
        "http://localhost/api/wallet-transfers",
        {
          fromWalletId: muniTunai.id,
          toWalletId: muniDana.id,
          amount: 0,
          transferDate: "2026-12-10",
        },
        cookie,
      ),
    );
    expect([400, 422]).toContain(zeroAmount.status);

    const decimalAmount = await transferRoute(
      jsonRequest(
        "http://localhost/api/wallet-transfers",
        {
          fromWalletId: muniTunai.id,
          toWalletId: muniDana.id,
          amount: 1000.5,
          transferDate: "2026-12-10",
        },
        cookie,
      ),
    );
    expect([400, 422]).toContain(decimalAmount.status);

    expect(await db.select().from(walletTransfers)).toHaveLength(0);
  });
});
