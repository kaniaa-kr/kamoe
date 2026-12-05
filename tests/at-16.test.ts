import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { POST as transferRoute } from "../app/api/wallet-transfers/route";
import { auditLogs, walletTransfers, wallets } from "../lib/db/schema";
import { getWalletBalances } from "../lib/wallets/balance";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { getWallet, jsonRequest } from "./helpers/members";
import { setWalletBalance } from "./helpers/transactions";

describe("AT-16 — penolakan transfer dengan kantong tidak valid atau tidak aktif", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("menolak UUID kantong yang tidak ada di wallets tanpa menyimpan record", async () => {
    const cookie = await validSessionCookie();
    const db = getTestDb();
    const muniTunai = await setWalletBalance("Muni (Tunai)", 1_000_000);
    const unknownId = crypto.randomUUID();

    const unknownTo = await transferRoute(
      jsonRequest(
        "http://localhost/api/wallet-transfers",
        {
          fromWalletId: muniTunai.id,
          toWalletId: unknownId,
          amount: 100_000,
          transferDate: "2026-12-10",
        },
        cookie,
      ),
    );
    expect([400, 422]).toContain(unknownTo.status);

    const unknownFrom = await transferRoute(
      jsonRequest(
        "http://localhost/api/wallet-transfers",
        {
          fromWalletId: unknownId,
          toWalletId: muniTunai.id,
          amount: 100_000,
          transferDate: "2026-12-10",
        },
        cookie,
      ),
    );
    expect([400, 422]).toContain(unknownFrom.status);

    expect(await db.select().from(walletTransfers)).toHaveLength(0);
    expect(
      await db.select().from(auditLogs).where(eq(auditLogs.entityType, "WALLET_TRANSFER")),
    ).toHaveLength(0);

    const balances = await getWalletBalances(db);
    expect(balances.find((w) => w.id === muniTunai.id)?.balance).toBe(1_000_000);
  });

  it("menolak transfer jika kantong asal atau tujuan memiliki is_active = FALSE", async () => {
    const cookie = await validSessionCookie();
    const db = getTestDb();
    const muniTunai = await setWalletBalance("Muni (Tunai)", 1_000_000);
    const muniDana = await getWallet("Muni (DANA)");
    await setWalletBalance("Muni (DANA)", 200_000);

    await db.update(wallets).set({ isActive: false }).where(eq(wallets.id, muniDana.id));

    const inactiveTo = await transferRoute(
      jsonRequest(
        "http://localhost/api/wallet-transfers",
        {
          fromWalletId: muniTunai.id,
          toWalletId: muniDana.id,
          amount: 100_000,
          transferDate: "2026-12-10",
        },
        cookie,
      ),
    );
    expect([400, 422]).toContain(inactiveTo.status);

    const inactiveFrom = await transferRoute(
      jsonRequest(
        "http://localhost/api/wallet-transfers",
        {
          fromWalletId: muniDana.id,
          toWalletId: muniTunai.id,
          amount: 100_000,
          transferDate: "2026-12-10",
        },
        cookie,
      ),
    );
    expect([400, 422]).toContain(inactiveFrom.status);

    expect(await db.select().from(walletTransfers)).toHaveLength(0);
    expect(
      await db.select().from(auditLogs).where(eq(auditLogs.entityType, "WALLET_TRANSFER")),
    ).toHaveLength(0);

    const balances = await getWalletBalances(db);
    expect(balances.find((w) => w.id === muniTunai.id)?.balance).toBe(1_000_000);
    expect(balances.find((w) => w.id === muniDana.id)?.balance).toBe(200_000);
  });
});
