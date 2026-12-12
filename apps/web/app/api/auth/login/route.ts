import {
  authenticateByPin,
  authenticateUser,
  getSessionContext,
  listUserMemberships,
  recordLogin,
  writeAudit,
} from "@vis/db";
import { NextResponse } from "next/server";
import { createSessionToken, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "../../../../lib/auth";
import {
  clearLoginFailures,
  lockoutRemaining,
  loginKey,
  recordLoginFailure,
} from "../../../../lib/auth-lockout";
import {
  errorResponse,
  jsonError,
  loginSchema,
  readJson,
  sessionSummary,
  unauthorizedError,
  validationError,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const parsed = loginSchema.safeParse(await readJson(request));
    if (!parsed.success) return validationError(parsed.error);
    const { username, pin, orgSlug } = parsed.data;
    const throttleKey = loginKey(request, username);
    const lockedFor = lockoutRemaining(throttleKey);
    if (lockedFor > 0) {
      return errorResponse(
        "too_many_attempts",
        "Too many login attempts. Wait a few minutes and try again.",
        429,
        { retryAfterSeconds: lockedFor },
      );
    }

    const failed = (message: string, status = 401) => {
      recordLoginFailure(throttleKey);
      writeAudit({
        orgId: null,
        actor: username?.trim() || "PIN login",
        action: "auth.login_failed",
        entity: "user",
        detail: { reason: message },
      });
      if (status === 403) return errorResponse("forbidden", message, 403);
      return unauthorizedError(message);
    };

    let userId: string;
    if (username) {
      const result = authenticateUser(username, pin);
      if ("error" in result) {
        if (result.error === "inactive") {
          return failed("This account is disabled", 403);
        }
        return failed("Name or PIN is incorrect");
      }
      userId = result.user.id;
    } else {
      const matches = authenticateByPin(pin);
      if (matches.length === 0) return failed("That PIN does not match");
      if (matches.length > 1) {
        recordLoginFailure(throttleKey);
        return errorResponse(
          "ambiguous_login",
          "This PIN belongs to more than one account. Enter your username too.",
          409,
        );
      }
      userId = matches[0].id;
      recordLogin(userId);
    }

    const memberships = listUserMemberships(userId).filter(
      (membership) => membership.orgStatus === "active",
    );
    const membership = orgSlug
      ? memberships.find(
          (entry) =>
            entry.orgSlug === orgSlug || entry.orgName.toLowerCase() === orgSlug.toLowerCase(),
        )
      : memberships[0];
    const orgId = membership?.orgId ?? "";
    const context = getSessionContext(userId, orgId || null);
    if (!context) return unauthorizedError("The account could not be loaded");
    if (!context.org && !context.platformAdmin) {
      return errorResponse(
        "forbidden",
        "This account has no active organization. Ask a platform administrator to restore access.",
        403,
      );
    }

    clearLoginFailures(throttleKey);
    const token = await createSessionToken({
      userId,
      orgId,
      sessionVersion: context.sessionVersion,
      platformAdmin: context.platformAdmin,
    });
    writeAudit({
      orgId: context.org?.id ?? null,
      actorId: userId,
      actor: context.user.name,
      action: "auth.login",
      entity: "user",
      entityId: userId,
      detail: { orgId: context.org?.id ?? null },
    });

    const response = NextResponse.json({
      ok: true,
      session: sessionSummary({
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
      }),
      redirectTo: context.org ? "/" : "/superadmin",
    });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: SESSION_MAX_AGE_SECONDS,
      path: "/",
    });
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
