export function assertSafeDevResetEnv(env: { NODE_ENV?: string; DATABASE_URL?: string }): void {
  if (env.NODE_ENV === "production") {
    throw new Error("dev:reset-ratelimit dilarang dijalankan saat NODE_ENV=production.");
  }

  const rawUrl = env.DATABASE_URL?.trim() ?? "";
  if (!rawUrl) {
    throw new Error("DATABASE_URL kosong. Isi DATABASE_URL ke database lokal.");
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("DATABASE_URL tidak valid dan gagal di-parse.");
  }

  const host = parsed.hostname.toLowerCase();
  if (host.includes("supabase") || host.includes("pooler")) {
    throw new Error(
      `dev:reset-ratelimit dilarang mengarah ke host "${parsed.hostname}" (supabase/pooler).`,
    );
  }
}
