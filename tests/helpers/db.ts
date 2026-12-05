import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../../lib/db/schema";
import { runMigrations } from "../../lib/db/migrate";
import { seedDatabase } from "../../lib/db/seed";

let client: ReturnType<typeof postgres> | undefined;
let db: PostgresJsDatabase<typeof schema> | undefined;
let originalDatabaseUrl: string | undefined;

export function assertSafeTestDatabaseUrl(
  rawTestUrl: string | undefined,
  rawDatabaseUrl: string | undefined,
): string {
  const trimmedTestUrl = rawTestUrl?.trim() ?? "";
  if (!trimmedTestUrl) {
    throw new Error(
      "TEST_DATABASE_URL kosong. Jalankan `docker compose up -d postgres` lalu isi TEST_DATABASE_URL ke database lokal *test*.",
    );
  }

  const trimmedDatabaseUrl = rawDatabaseUrl?.trim() ?? "";
  if (trimmedDatabaseUrl && trimmedTestUrl === trimmedDatabaseUrl) {
    throw new Error(
      "TEST_DATABASE_URL tidak boleh sama dengan DATABASE_URL agar data dev/produksi tidak terhapus.",
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmedTestUrl);
  } catch {
    throw new Error(`TEST_DATABASE_URL tidak valid dan gagal di-parse: "${trimmedTestUrl}".`);
  }

  const host = parsed.hostname.toLowerCase();
  if (host.includes("supabase")) {
    throw new Error(`TEST_DATABASE_URL dilarang mengarah ke host Supabase ("${parsed.hostname}").`);
  }
  if (host.includes("pooler")) {
    throw new Error(`TEST_DATABASE_URL dilarang mengarah ke host pooler ("${parsed.hostname}").`);
  }

  const dbName = parsed.pathname.replace(/^\/+/, "").split("/")[0]?.toLowerCase() ?? "";
  if (!dbName.includes("test")) {
    throw new Error(
      `Nama database pada TEST_DATABASE_URL harus mengandung "test" (ditemukan: "${dbName || "-"}").`,
    );
  }

  return trimmedTestUrl;
}

export function getTestDb(): PostgresJsDatabase<typeof schema> {
  if (!db) {
    throw new Error("Database uji belum diinisialisasi. Panggil setupTestDatabase() lebih dulu.");
  }
  return db;
}

export async function setupTestDatabase(): Promise<void> {
  const baselineDatabaseUrl = originalDatabaseUrl ?? process.env.DATABASE_URL;
  const safeTestUrl = assertSafeTestDatabaseUrl(process.env.TEST_DATABASE_URL, baselineDatabaseUrl);

  if (originalDatabaseUrl === undefined) {
    originalDatabaseUrl = process.env.DATABASE_URL;
  }
  process.env.DATABASE_URL = safeTestUrl;
  process.env.SESSION_SECRET ??= "kamoe-test-session-secret-0123456789abcdef";

  await runMigrations(safeTestUrl);

  client = postgres(safeTestUrl, { max: 1 });
  db = drizzle(client, { schema });
}

export async function resetTestDatabase(): Promise<void> {
  assertSafeTestDatabaseUrl(
    process.env.TEST_DATABASE_URL,
    originalDatabaseUrl ?? process.env.DATABASE_URL,
  );
  const database = getTestDb();
  await database.execute(
    sql`TRUNCATE TABLE wallet_transfers, transaction_items, transactions, budget_items, members, wallets, audit_logs, app_settings RESTART IDENTITY CASCADE`,
  );
  await seedDatabase(database);
}

export async function closeTestDatabase(): Promise<void> {
  if (client) {
    await client.end();
  }
  client = undefined;
  db = undefined;
  if (originalDatabaseUrl !== undefined) {
    process.env.DATABASE_URL = originalDatabaseUrl;
  }
  originalDatabaseUrl = undefined;
}
