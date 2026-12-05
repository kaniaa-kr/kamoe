import { describe, expect, it } from "bun:test";
import { assertSafeDevResetEnv } from "../lib/auth/reset-ratelimit-guard";

const LOCAL = "postgresql://kamoe:pw@127.0.0.1:5433/kamoe_dev";

describe("guard dev:reset-ratelimit", () => {
  it("menerima DATABASE_URL lokal di mode development", () => {
    expect(() =>
      assertSafeDevResetEnv({ NODE_ENV: "development", DATABASE_URL: LOCAL }),
    ).not.toThrow();
  });

  it("menolak NODE_ENV=production", () => {
    expect(() => assertSafeDevResetEnv({ NODE_ENV: "production", DATABASE_URL: LOCAL })).toThrow(
      /production/,
    );
  });

  it("menolak DATABASE_URL kosong", () => {
    expect(() => assertSafeDevResetEnv({ NODE_ENV: "development", DATABASE_URL: "" })).toThrow(
      /kosong/,
    );
  });

  it("menolak DATABASE_URL yang tidak bisa di-parse", () => {
    expect(() =>
      assertSafeDevResetEnv({ NODE_ENV: "development", DATABASE_URL: "bukan-url" }),
    ).toThrow(/tidak valid/);
  });

  it("menolak host supabase (case-insensitive)", () => {
    expect(() =>
      assertSafeDevResetEnv({
        NODE_ENV: "development",
        DATABASE_URL: "postgresql://u:p@DB.Supabase.co:5432/postgres",
      }),
    ).toThrow(/supabase/i);
  });

  it("menolak host pooler (case-insensitive)", () => {
    expect(() =>
      assertSafeDevResetEnv({
        NODE_ENV: "development",
        DATABASE_URL: "postgresql://u:p@aws-0-ap-south-1.POOLER.example.com:6543/postgres",
      }),
    ).toThrow(/pooler/i);
  });
});
