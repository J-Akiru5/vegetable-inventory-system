/** Routes that never require a session. */
export const WELCOME_PATH = "/welcome";
export const LOGIN_PATH = "/login";

const PUBLIC_PATHS = new Set([LOGIN_PATH, "/offline", WELCOME_PATH]);

function normalizePath(pathname: string): string {
  if (pathname.length <= 1) return pathname;
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed || "/";
}

/** Public pages render without a session. */
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(normalizePath(pathname));
}

/**
 * A local path that is safe to use as `next` after login. Rejects protocol-relative,
 * absolute and backslash paths so a crafted link cannot become an open redirect.
 */
export function isSafeNextPath(value: string | null | undefined): value is string {
  if (!value || !value.startsWith("/")) return false;
  if (value.startsWith("//") || value.includes("\\")) return false;
  if (value === LOGIN_PATH || value.startsWith(`${LOGIN_PATH}?`)) return false;
  if (value.startsWith(`${LOGIN_PATH}/`) || value.startsWith(`${LOGIN_PATH}#`)) return false;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f) return false;
  }
  return true;
}

/**
 * Where a signed-out visitor should be sent. The root is the public welcome page;
 * every other protected path goes to login with a safe local `next` value.
 */
export function unauthenticatedDestination(pathname: string, search = ""): string {
  const normalized = normalizePath(pathname);
  if (normalized === "/") return WELCOME_PATH;

  const suffix = search && !search.startsWith("?") ? `?${search}` : search;
  const next = `${normalized}${suffix}`;
  if (!isSafeNextPath(next)) return LOGIN_PATH;

  return `${LOGIN_PATH}?${new URLSearchParams({ next }).toString()}`;
}
