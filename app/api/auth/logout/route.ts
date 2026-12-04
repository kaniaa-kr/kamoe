import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "../../../../lib/constants";
import { sessionCookieOptions } from "../../../../lib/auth/session";

export async function POST(): Promise<NextResponse> {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", { ...sessionCookieOptions(), maxAge: 0 });
  return response;
}
