import { drizzle } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;

type DbState = {
  url: string;
  client: ReturnType<typeof postgres>;
  db: Db;
};

const globalForDb = globalThis as typeof globalThis & {
  __kamoeDbState?: DbState;
};

const POSTGRES_OPTIONS = {
  max: 5,
  max_pipeline: 1,
  prepare: false,
  idle_timeout: 20,
  connect_timeout: 10,
} as const;

function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL belum diset. Isi variabel tersebut di environment.");
  }
  return url;
}

export function createDb(url: string): Db {
  const sql = postgres(url, POSTGRES_OPTIONS);
  return drizzle(sql, { schema });
}

export function getDb(): Db {
  const url = requireDatabaseUrl();
  const existing = globalForDb.__kamoeDbState;
  if (existing && existing.url === url) {
    return existing.db;
  }

  if (existing) {
    void existing.client.end({ timeout: 5 });
  }

  const sql = postgres(url, POSTGRES_OPTIONS);
  const instance = drizzle(sql, { schema });
  globalForDb.__kamoeDbState = { url, client: sql, db: instance };
  return instance;
}

export async function closeDb(): Promise<void> {
  const existing = globalForDb.__kamoeDbState;
  globalForDb.__kamoeDbState = undefined;
  if (existing) {
    await existing.client.end({ timeout: 5 });
  }
}
