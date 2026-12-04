import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import bcrypt from "bcryptjs";
import { POST as loginRoute } from "../app/api/auth/login/route";
import { SESSION_COOKIE_NAME } from "../lib/constants";
import {
  clearAllRateLimits,
  recordFailure,
  resetRateLimit,
  checkRateLimit,
} from "../lib/auth/rate-limit";
import { createSessionToken, verifySessionToken } from "../lib/auth/session";

const TEST_PIN = "123456";

function loginRequest(pin: string, ip: string): Request {
  return new Request("http://localhost/api/auth/login", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify({ pin }),
  });
}

describe("autentikasi PIN", () => {
  beforeEach(() => {
    process.env.SESSION_SECRET = "kamoe-test-session-secret-0123456789abcdef";
    process.env.PIN_HASH = bcrypt.hashSync(TEST_PIN, 10);
    clearAllRateLimits();
  });

  afterEach(() => {
    clearAllRateLimits();
  });

  it("membuat dan memverifikasi token sesi 7 hari", async () => {
    const token = await createSessionToken();
    const payload = await verifySessionToken(token);
    expect(payload).not.toBeNull();
    const expiresAt = payload?.exp ?? 0;
    expect(expiresAt).toBeGreaterThan(Date.now());
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(7 * 24 * 60 * 60 * 1000);

    expect(await verifySessionToken(`${token}tampered`)).toBeNull();
  });

  it("menolak PIN dengan format salah", async () => {
    const response = await loginRoute(loginRequest("12345", "10.0.0.1"));
    expect(response.status).toBe(400);
  });

  it("menolak PIN yang salah", async () => {
    const response = await loginRoute(loginRequest("999999", "10.0.0.2"));
    expect(response.status).toBe(401);
  });

  it("menerima PIN benar dan mengirim cookie HttpOnly/Secure 7 hari", async () => {
    const response = await loginRoute(loginRequest(TEST_PIN, "10.0.0.3"));
    expect(response.status).toBe(200);
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("secure");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");
    expect(setCookie.toLowerCase()).toContain("max-age=604800");
  });

  it("memblokir IP setelah 5 kegagalan dalam 15 menit", async () => {
    const ip = "10.0.0.4";
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await loginRoute(loginRequest("999999", ip));
      expect(response.status).toBe(401);
    }
    const blocked = await loginRoute(loginRequest(TEST_PIN, ip));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });

  it("rate limit terpisah per IP dan reset setelah sukses", () => {
    const now = Date.now();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      recordFailure("10.0.0.5", now);
    }
    expect(checkRateLimit("10.0.0.5", now).allowed).toBe(false);
    expect(checkRateLimit("10.0.0.6", now).allowed).toBe(true);
    resetRateLimit("10.0.0.5");
    expect(checkRateLimit("10.0.0.5", now).allowed).toBe(true);
  });
});
