/**
 * In-memory login throttling for the single-process local server. It protects
 * the PIN path from trivial enumeration without adding a database dependency.
 * A restart clears the counters; that is acceptable for this local app.
 */

const WINDOW_MS = 5 * 60_000;
const MAX_FAILURES = 5;

interface Attempt {
  count: number;
  resetAt: number;
}

const attempts = new Map<string, Attempt>();

export function loginKey(request: Request, login?: string): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip") || "local";
  return login ? `user:${ip}:${login.trim().toLowerCase()}` : `pin:${ip}`;
}

export function lockoutRemaining(key: string): number {
  const row = attempts.get(key);
  if (!row) return 0;
  if (row.resetAt <= Date.now()) {
    attempts.delete(key);
    return 0;
  }
  if (row.count < MAX_FAILURES) return 0;
  return Math.ceil((row.resetAt - Date.now()) / 1000);
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const row = attempts.get(key);
  if (!row || row.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  row.count += 1;
}

export function clearLoginFailures(key: string): void {
  attempts.delete(key);
}
