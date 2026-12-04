import { getSessionFromRequest, type SessionPayload } from "./session";

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function requireSession(request: Request): Promise<SessionPayload | null> {
  return getSessionFromRequest(request);
}

const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/auth/logout"];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
