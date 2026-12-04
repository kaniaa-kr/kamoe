import { SESSION_COOKIE_NAME } from "../../lib/constants";
import { createSessionToken } from "../../lib/auth/session";

export async function validSessionCookie(): Promise<string> {
  const token = await createSessionToken();
  return `${SESSION_COOKIE_NAME}=${token}`;
}
