import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../../lib/db/schema";
import { runMigrations } from "../../lib/db/migrate";
import { seedDatabase } from "../../lib/db/seed";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

let client: ReturnType<typeof postgres> | undefined;
let db: PostgresJsDatabase<typeof schema> | undefined;

export function getTestDb(): PostgresJsDatabase<typeof schema> {
  if (!db) {
    throw new Error("Database uji belum diinisialisasi. Panggil setupTestDatabase() lebih dulu.");
  }
  return db;
}

export async function setupTestDatabase(): Promise<void> {
  if (!testDatabaseUrl) {
    throw new Error(
      "TEST_DATABASE_URL belum diset. Jalankan `docker compose up -d postgres` lalu isi TEST_DATABASE_URL.",
    );
  }

  process.env.DATABASE_URL = testDatabaseUrl;
  process.env.SESSION_SECRET ??= "kamoe-test-session-secret-0123456789abcdef";

  await runMigrations(testDatabaseUrl);

  client = postgres(testDatabaseUrl, { max: 1 });
  db = drizzle(client, { schema });
}

export async function resetTestDatabase(): Promise<void> {
  const database = getTestDb();
  await database.execute(
    sql`TRUNCATE TABLE transaction_items, transactions, budget_items, members, wallets, audit_logs, app_settings RESTART IDENTITY CASCADE`,
  );
  await seedDatabase(database);
}

export async function closeTestDatabase(): Promise<void> {
  if (client) {
    await client.end();
  }
  client = undefined;
  db = undefined;
}
