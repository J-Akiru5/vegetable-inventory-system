import { SESSION_COOKIE, verifySessionToken } from "../auth";
import { unauthorizedError } from "./errors";

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    const key = part.slice(0, separator).trim();
    if (key !== name) continue;
    const raw = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

export async function isAuthenticated(request: Request): Promise<boolean> {
  return verifySessionToken(readCookie(request, SESSION_COOKIE));
}

/**
 * Returns a 401 response when the session cookie is missing or invalid,
 * or null when the request may continue.
 */
export async function requireSession(request: Request): Promise<Response | null> {
  if (await isAuthenticated(request)) return null;
  return unauthorizedError();
}
