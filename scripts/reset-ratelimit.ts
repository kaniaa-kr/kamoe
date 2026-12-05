import { assertSafeDevResetEnv } from "../lib/auth/reset-ratelimit-guard";

try {
  assertSafeDevResetEnv({
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

console.log(
  "Rate-limit login disimpan di memori server dev (bukan database).\n" +
    "Script ini tidak dapat menghapusnya dari proses lain.\n" +
    "Untuk mereset rate-limit, hentikan lalu jalankan ulang `bun run dev`.",
);
