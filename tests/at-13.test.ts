import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { POST as importRoute } from "../app/api/import/route";
import { POST as transferRoute } from "../app/api/wallet-transfers/route";
import { DELETE as deleteTransferRoute } from "../app/api/wallet-transfers/[id]/route";
import { getDashboardData } from "../lib/dashboard/queries";
import { auditLogs, walletTransfers } from "../lib/db/schema";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import { FIXTURE_PATH } from "./helpers/fixture";
import { buildImportRequest } from "./helpers/import-request";
import { getWallet, jsonRequest } from "./helpers/members";
import { deleteRequest } from "./helpers/transactions";

describe("AT-13 — pembatalan (soft-delete) transfer saldo", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("menandai is_deleted = TRUE, mengembalikan saldo, dan mencatat audit DELETE", async () => {
    const cookie = await validSessionCookie();
    const importRes = await importRoute(
      await buildImportRequest({
        filePath: FIXTURE_PATH,
        initialBalanceMuni: 2_051_400,
        initialBalanceMuniDana: 0,
        initialBalanceRiri: 0,
        cookie,
      }),
    );
    expect(importRes.status).toBe(200);

    const db = getTestDb();
    const muniTunai = await getWallet("Muni (Tunai)");
    const muniDana = await getWallet("Muni (DANA)");

    const createRes = await transferRoute(
      jsonRequest(
        "http://localhost/api/wallet-transfers",
        {
          fromWalletId: muniTunai.id,
          toWalletId: muniDana.id,
          amount: 500_000,
          transferDate: "2026-12-10",
          notes: "Top up DANA untuk bayar vendor",
        },
        cookie,
      ),
    );
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()).transfer;

    const deleteRes = await deleteTransferRoute(
      deleteRequest(`http://localhost/api/wallet-transfers/${created.id}`, cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    const deleteBody = await deleteRes.json();

    expect(deleteRes.status).toBe(200);
    expect(deleteBody.ok).toBe(true);
    expect(deleteBody.transfer.isDeleted).toBe(true);

    const rows = await db.select().from(walletTransfers).where(eq(walletTransfers.id, created.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].isDeleted).toBe(true);

    const dashboard = await getDashboardData(db);
    expect(dashboard.kasRiil).toBe(3_896_900);
    expect(dashboard.wallets.find((w) => w.id === muniTunai.id)?.balance).toBe(3_896_900);
    expect(dashboard.wallets.find((w) => w.id === muniDana.id)?.balance).toBe(0);

    const logs = await db.select().from(auditLogs).where(eq(auditLogs.entityId, created.id));
    const deleteLog = logs.find(
      (log) => log.entityType === "WALLET_TRANSFER" && log.action === "DELETE",
    );
    expect(deleteLog).toBeDefined();
    expect(deleteLog?.payload).toMatchObject({
      from_wallet_id: muniTunai.id,
      to_wallet_id: muniDana.id,
      amount: 500_000,
      transfer_date: "2026-12-10",
      from_balance_before: 3_396_900,
      from_balance_after: 3_896_900,
      to_balance_before: 500_000,
      to_balance_after: 0,
      actor: "BENDAHARA",
      notes: "Top up DANA untuk bayar vendor",
    });

    const secondDelete = await deleteTransferRoute(
      deleteRequest(`http://localhost/api/wallet-transfers/${created.id}`, cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(secondDelete.status).toBe(409);
  });
});
