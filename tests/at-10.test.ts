import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { POST as importRoute } from "../app/api/import/route";
import { budgetItems, members, transactionItems, transactions, wallets } from "../lib/db/schema";
import { validSessionCookie } from "./helpers/auth";
import { closeTestDatabase, getTestDb, resetTestDatabase, setupTestDatabase } from "./helpers/db";
import {
  assertFixtureIntegrity,
  createDuplicateKuitansiFixture,
  fixtureSha256,
} from "./helpers/fixture";
import { buildImportRequest } from "./helpers/import-request";

describe("AT-10 — penolakan duplikat KUITANSI antar-grup", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it("mengembalikan 422 dan tidak menyimpan record apa pun", async () => {
    await assertFixtureIntegrity();
    const hashBefore = await fixtureSha256();
    const duplicate = await createDuplicateKuitansiFixture();

    try {
      const cookie = await validSessionCookie();
      const request = await buildImportRequest({
        filePath: duplicate.filePath,
        initialBalanceMuni: 2_051_400,
        initialBalanceRiri: 0,
        cookie,
      });
      const response = await importRoute(request);
      const body = await response.json();

      expect(response.status).toBe(422);
      expect(body.error).toBe("DUPLICATE_KUITANSI");
      expect(body.duplicates).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: "Nota Sekretaris 3.1",
            rows: expect.arrayContaining([6, 20]),
          }),
        ]),
      );

      const db = getTestDb();
      const [memberRows, budgetRows, transactionRows, itemRows, walletRows] = await Promise.all([
        db.select().from(members),
        db.select().from(budgetItems),
        db.select().from(transactions),
        db.select().from(transactionItems),
        db.select().from(wallets),
      ]);
      expect(memberRows).toHaveLength(0);
      expect(budgetRows).toHaveLength(0);
      expect(transactionRows).toHaveLength(0);
      expect(itemRows).toHaveLength(0);
      expect(walletRows).toHaveLength(2);
    } finally {
      await duplicate.cleanup();
    }

    expect(await fixtureSha256()).toBe(hashBefore);
  });
});
