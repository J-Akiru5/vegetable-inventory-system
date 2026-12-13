import {
  listUserMemberships,
  type MemberRole,
  type Organization,
  type Permission,
  type SessionContext,
} from "@vis/db";
import {
  getAuthenticatedUser,
  loadSessionContext,
  readActiveOrgCookie,
  resolveActiveOrg,
} from "../supabase/session";
import { errorResponse, unauthorizedError } from "./errors";

export interface AuthContext {
  userId: string;
  userName: string;
  username: string;
  email: string | null;
  /** Email used to sign in with Supabase Auth, if it differs from the profile. */
  authEmail: string | null;
  orgId: string | null;
  orgName: string | null;
  orgSlug: string | null;
  org: Organization | null;
  role: MemberRole | null;
  membershipId: string | null;
  permissions: Permission[];
  platformAdmin: boolean;
}

export type AuthResult = { ok: true; context: AuthContext } | { ok: false; response: Response };

export function toAuthContext(
  context: SessionContext,
  authEmail: string | null = context.user.email,
): AuthContext {
  return {
    userId: context.user.id,
    userName: context.user.name,
    username: context.user.username,
    email: context.user.email,
    authEmail,
    orgId: context.org?.id ?? null,
    orgName: context.org?.name ?? null,
    orgSlug: context.org?.slug ?? null,
    org: context.org,
    role: context.membership?.role ?? null,
    membershipId: context.membership?.id ?? null,
    permissions: context.permissions,
    platformAdmin: context.platformAdmin,
  };
}

/**
 * Resolve the caller from the Supabase Auth session, then re-read the profile,
 * active membership and platform grant from the database. A valid auth session
 * without an active profile or organization has no app identity.
 *
 * The request argument is kept for route-handler call-site compatibility; the
 * cookie-bound Supabase client reads and refreshes cookies through Next's store.
 */
export async function getAuthContext(_request?: Request): Promise<AuthContext | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;

  const requestedOrg = await readActiveOrgCookie();
  const orgId = await resolveActiveOrg(user.userId, requestedOrg);
  const context = await loadSessionContext(user.userId, orgId);
  if (!context) return null;
  // A valid Supabase session is not enough: a removed membership with no
  // platform authority has no active identity in this app.
  if (!context.org && !context.platformAdmin) return null;
  return toAuthContext(context, user.email);
}

export async function isAuthenticated(request: Request): Promise<boolean> {
  const context = await getAuthContext(request);
  return Boolean(context && (context.org || context.platformAdmin));
}

/**
 * Route-handler guard. `permission` is checked against the tenant role and
 * per-membership overrides; a platform-only session fails a tenant permission
 * closed. Platform routes use `requirePlatformAdmin` instead.
 */
export async function requireAuth(request: Request, permission?: Permission): Promise<AuthResult> {
  const context = await getAuthContext(request);
  if (!context) return { ok: false, response: unauthorizedError() };
  if (permission) {
    if (!context.orgId) {
      return {
        ok: false,
        response: errorResponse("forbidden", "Choose an organization first", 403),
      };
    }
    if (!contextHasPermissionFromContext(context, permission)) {
      return {
        ok: false,
        response: errorResponse(
          "forbidden",
          `Your role does not allow ${permission.replaceAll("_", " ")}`,
          403,
        ),
      };
    }
  }
  return { ok: true, context };
}

export async function requirePlatformAdmin(request: Request): Promise<AuthResult> {
  const context = await getAuthContext(request);
  if (!context) return { ok: false, response: unauthorizedError() };
  if (!context.platformAdmin) {
    return {
      ok: false,
      response: errorResponse("forbidden", "Platform administrator access is required", 403),
    };
  }
  return { ok: true, context };
}

function contextHasPermissionFromContext(context: AuthContext, permission: Permission): boolean {
  return context.permissions.includes(permission);
}

/**
 * The client-facing session shape is unchanged from the custom-session era:
 * `{ authenticated, user, org, memberships, permissions, platformAdmin }`.
 */
export async function sessionSummary(context: AuthContext) {
  const memberships = await listUserMemberships(context.userId);
  return {
    authenticated: true as const,
    user: {
      id: context.userId,
      name: context.userName,
      username: context.username,
      email: context.email,
    },
    org: context.org
      ? {
          id: context.org.id,
          name: context.org.name,
          slug: context.org.slug,
          status: context.org.status,
          plan: context.org.plan,
          role: context.role,
        }
      : null,
    memberships: memberships.map((membership) => ({
      orgId: membership.orgId,
      orgName: membership.orgName,
      orgSlug: membership.orgSlug,
      orgStatus: membership.orgStatus,
      role: membership.role,
    })),
    permissions: context.permissions,
    platformAdmin: context.platformAdmin,
  };
}
