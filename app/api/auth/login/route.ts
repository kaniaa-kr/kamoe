import { NextResponse } from "next/server";
import { z } from "zod";
import { PIN_LENGTH, SESSION_COOKIE_NAME } from "../../../../lib/constants";
import { getClientIp } from "../../../../lib/auth/guard";
import { verifyPin } from "../../../../lib/auth/pin";
import { checkRateLimit, recordFailure, resetRateLimit } from "../../../../lib/auth/rate-limit";
import { createSessionToken, sessionCookieOptions } from "../../../../lib/auth/session";

const loginSchema = z.object({
  pin: z.string().regex(new RegExp(`^\\d{${PIN_LENGTH}}$`), `PIN harus ${PIN_LENGTH} digit angka.`),
});

export async function POST(request: Request): Promise<NextResponse> {
  const ip = getClientIp(request);
  const rateLimit = checkRateLimit(ip);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: "RATE_LIMITED",
        message: `Terlalu banyak percobaan. Coba lagi dalam ${rateLimit.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { "retry-after": String(rateLimit.retryAfterSeconds) },
      },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Body permintaan harus berupa JSON yang valid." },
      { status: 400 },
    );
  }

  const parsed = loginSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: `PIN harus terdiri dari tepat ${PIN_LENGTH} digit angka.`,
      },
      { status: 400 },
    );
  }

  const pinHash = process.env.PIN_HASH;
  if (!pinHash) {
    return NextResponse.json(
      { error: "CONFIGURATION_ERROR", message: "PIN_HASH belum dikonfigurasi di server." },
      { status: 500 },
    );
  }

  const valid = await verifyPin(parsed.data.pin, pinHash);
  if (!valid) {
    recordFailure(ip);
    return NextResponse.json(
      { error: "INVALID_PIN", message: "PIN tidak sesuai. Silakan coba lagi." },
      { status: 401 },
    );
  }

  resetRateLimit(ip);
  const token = await createSessionToken();
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
  return response;
}
