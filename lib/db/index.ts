import { drizzle } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;

let client: ReturnType<typeof postgres> | undefined;
let db: Db | undefined;

function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL belum diset. Isi variabel tersebut di environment.");
  }
  return url;
}

export function createDb(url: string): Db {
  const sql = postgres(url, { max: 1, prepare: false });
  return drizzle(sql, { schema });
}

export function getDb(): Db {
  if (!db) {
    const sql = postgres(requireDatabaseUrl(), { max: 1, prepare: false });
    client = sql;
    db = drizzle(sql, { schema });
  }
  return db;
}

export async function closeDb(): Promise<void> {
  if (client) {
    await client.end();
  }
  client = undefined;
  db = undefined;
}
