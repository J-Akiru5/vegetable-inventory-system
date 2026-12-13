import { getSessionContext, listUserMemberships, type SessionContext } from "@vis/db";
import { cookies } from "next/headers";
import { ACTIVE_ORG_COOKIE } from "../auth";
import { createSupabaseServerClient } from "./server";

export interface AuthenticatedUser {
  userId: string;
  email: string | null;
}

/**
 * Validate the Supabase Auth session. `getUser()` verifies the access token with
 * Supabase Auth (not just the cookie contents) and refreshes it when needed.
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return { userId: data.user.id, email: data.user.email ?? null };
}

/** Read the active organization cookie without trusting it. */
export async function readActiveOrgCookie(): Promise<string | null> {
  const store = await cookies();
  return store.get(ACTIVE_ORG_COOKIE)?.value ?? null;
}

/**
 * Pick the requested organization only when the profile has an active
 * membership in it; otherwise fall back to the first active membership. A
 * platform-only account has no tenant organization.
 */
export async function resolveActiveOrg(
  userId: string,
  requestedOrgId?: string | null,
): Promise<string | null> {
  const memberships = await listUserMemberships(userId);
  const active = memberships.filter((membership) => membership.orgStatus === "active");
  if (requestedOrgId) {
    const match = active.find((membership) => membership.orgId === requestedOrgId);
    if (match) return match.orgId;
  }
  return active[0]?.orgId ?? null;
}

/**
 * Load the authoritative profile, membership, permissions and platform grant.
 * The Supabase Auth user id is the `public.users` profile id.
 */
export async function loadSessionContext(
  userId: string,
  orgId: string | null,
): Promise<SessionContext | null> {
  return getSessionContext(userId, orgId);
}
