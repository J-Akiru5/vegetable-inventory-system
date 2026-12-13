import {
  getAuthenticatedUser,
  loadSessionContext,
  readActiveOrgCookie,
  resolveActiveOrg,
} from "./supabase/session";

/** Server-component session lookup for layouts and pages. */
export async function getServerSession() {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const requestedOrg = await readActiveOrgCookie();
  const orgId = await resolveActiveOrg(user.userId, requestedOrg);
  const context = await loadSessionContext(user.userId, orgId);
  if (!context) return null;
  if (!context.org && !context.platformAdmin) return null;
  return context;
}
