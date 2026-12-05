import { afterAll, describe, expect, it } from "bun:test";
import {
  assertSafeTestDatabaseUrl,
  closeTestDatabase,
  resetTestDatabase,
  setupTestDatabase,
} from "./helpers/db";

const ORIGINAL_TEST_URL = process.env.TEST_DATABASE_URL;
const ORIGINAL_DB_URL = process.env.DATABASE_URL;

async function withEnv(
  testUrl: string | undefined,
  databaseUrl: string | undefined,
  fn: () => Promise<void>,
) {
  try {
    if (testUrl === undefined) delete process.env.TEST_DATABASE_URL;
    else process.env.TEST_DATABASE_URL = testUrl;

    if (databaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = databaseUrl;

    await fn();
  } finally {
    if (ORIGINAL_TEST_URL === undefined) delete process.env.TEST_DATABASE_URL;
    else process.env.TEST_DATABASE_URL = ORIGINAL_TEST_URL;

    if (ORIGINAL_DB_URL === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = ORIGINAL_DB_URL;
  }
}

describe("AT-14 — guard ketat TEST_DATABASE_URL", () => {
  afterAll(async () => {
    await closeTestDatabase();
  });

  const dangerousCases: Array<{
    label: string;
    testUrl: string | undefined;
    databaseUrl: string | undefined;
  }> = [
    {
      label: "(a) TEST_DATABASE_URL kosong",
      testUrl: "",
      databaseUrl: "postgresql://kamoe:kamoe@127.0.0.1:5433/kamoe_dev",
    },
    {
      label: "(b) TEST_DATABASE_URL sama dengan DATABASE_URL",
      testUrl: "postgresql://kamoe:kamoe@127.0.0.1:5433/kamoe_test",
      databaseUrl: "postgresql://kamoe:kamoe@127.0.0.1:5433/kamoe_test",
    },
    {
      label: "(c) host mengandung supabase (case-insensitive, tanpa pooler)",
      testUrl: "postgresql://postgres:secret@db.AbCdEf.SuPaBaSe.co:5432/kamoe_test",
      databaseUrl: "postgresql://kamoe:kamoe@127.0.0.1:5433/kamoe_dev",
    },
    {
      label: "(d) host mengandung pooler (case-insensitive, tanpa supabase)",
      testUrl:
        "postgresql://postgres:secret@aws-0-ap-southeast-1.PoOlEr.example.com:6543/kamoe_test",
      databaseUrl: "postgresql://kamoe:kamoe@127.0.0.1:5433/kamoe_dev",
    },
    {
      label: "(e) nama database tidak mengandung test",
      testUrl: "postgresql://kamoe:kamoe@127.0.0.1:5433/kamoe_dev",
      databaseUrl: "postgresql://kamoe:kamoe@127.0.0.1:5433/kamoe_other",
    },
    {
      label: "(f) URL tidak valid (new URL gagal)",
      testUrl: "bukan-url-postgres",
      databaseUrl: "postgresql://kamoe:kamoe@127.0.0.1:5433/kamoe_dev",
    },
  ];

  for (const item of dangerousCases) {
    it(`menolak ${item.label} sebelum query apa pun`, async () => {
      expect(() => assertSafeTestDatabaseUrl(item.testUrl, item.databaseUrl)).toThrow();

      await withEnv(item.testUrl, item.databaseUrl, async () => {
        await expect(setupTestDatabase()).rejects.toThrow();
        await expect(resetTestDatabase()).rejects.toThrow();
      });
    });
  }

  it("menerima TEST_DATABASE_URL lokal yang mengandung TEST (case-insensitive) dan berbeda dari DATABASE_URL", () => {
    expect(
      assertSafeTestDatabaseUrl(
        "postgresql://kamoe:kamoe@127.0.0.1:5433/KAMOE_TEST",
        "postgresql://kamoe:kamoe@127.0.0.1:5433/kamoe_dev",
      ),
    ).toBe("postgresql://kamoe:kamoe@127.0.0.1:5433/KAMOE_TEST");
  });
});
