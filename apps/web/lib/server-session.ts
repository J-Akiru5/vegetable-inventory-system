import { getSessionContext } from "@vis/db";
import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySessionToken } from "./auth";

/** Server-component session lookup for layouts and pages. */
export async function getServerSession() {
  const store = await cookies();
  const payload = await verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!payload) return null;
  const context = getSessionContext(payload.sub, payload.org || null);
  if (!context || payload.ver !== context.sessionVersion) return null;
  return context;
}
