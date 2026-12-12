import {
  getSessionContext,
  listUserMemberships,
  type MemberRole,
  type Organization,
  type Permission,
  type SessionContext,
} from "@vis/db";
import { SESSION_COOKIE, verifySessionToken } from "../auth";
import { errorResponse, unauthorizedError } from "./errors";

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

export interface AuthContext {
  userId: string;
  userName: string;
  username: string;
  email: string | null;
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

function toAuthContext(context: SessionContext): AuthContext {
  return {
    userId: context.user.id,
    userName: context.user.name,
    username: context.user.username,
    email: context.user.email,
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

export async function getAuthContext(request: Request): Promise<AuthContext | null> {
  const payload = await verifySessionToken(readCookie(request, SESSION_COOKIE));
  if (!payload) return null;
  const context = getSessionContext(payload.sub, payload.org || null);
  if (!context) return null;
  // A PIN change increments the session generation, invalidating every token
  // issued before it, including tokens held on another device.
  if (payload.ver !== context.sessionVersion) return null;
  // A valid signature is not enough: a revoked membership with no platform
  // authority has no active identity in this app.
  if (!context.org && !context.platformAdmin) return null;
  return toAuthContext(context);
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

export function sessionSummary(context: AuthContext) {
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
    memberships: listUserMemberships(context.userId).map((membership) => ({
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
