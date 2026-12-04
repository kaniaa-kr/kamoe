import { RATE_LIMIT_MAX_FAILURES, RATE_LIMIT_WINDOW_MS } from "../constants";

type RateLimitEntry = {
  failures: number;
  resetAt: number;
};

const globalStore = globalThis as typeof globalThis & {
  __kamoeRateLimitStore?: Map<string, RateLimitEntry>;
};

const store = (globalStore.__kamoeRateLimitStore ??= new Map<string, RateLimitEntry>());

export type RateLimitStatus = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export function checkRateLimit(ip: string, now = Date.now()): RateLimitStatus {
  const entry = store.get(ip);
  if (!entry) return { allowed: true, retryAfterSeconds: 0 };

  if (now >= entry.resetAt) {
    store.delete(ip);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.failures >= RATE_LIMIT_MAX_FAILURES) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordFailure(ip: string, now = Date.now()): void {
  const entry = store.get(ip);
  if (!entry || now >= entry.resetAt) {
    store.set(ip, { failures: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return;
  }
  entry.failures += 1;
}

export function resetRateLimit(ip: string): void {
  store.delete(ip);
}

export function clearAllRateLimits(): void {
  store.clear();
}
