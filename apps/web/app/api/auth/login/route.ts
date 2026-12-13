import { getSessionContext, listUserMemberships, recordLogin } from "@vis/db";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ACTIVE_ORG_COOKIE, LEGACY_SESSION_COOKIE } from "../../../../lib/auth";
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
  toAuthContext,
  unauthorizedError,
  validationError,
} from "../../../../lib/http";
import { audit } from "../../../../lib/supabase/audit";
import {
  activeOrgCookieOptions,
  createSupabaseServerClient,
} from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const parsed = loginSchema.safeParse(await readJson(request));
    if (!parsed.success) return validationError(parsed.error);
    const { email, password, orgSlug } = parsed.data;
    const throttleKey = loginKey(request, email);
    const lockedFor = lockoutRemaining(throttleKey);
    if (lockedFor > 0) {
      return errorResponse(
        "too_many_attempts",
        "Too many login attempts. Wait a few minutes and try again.",
        429,
        { retryAfterSeconds: lockedFor },
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      recordLoginFailure(throttleKey);
      await audit({
        orgId: null,
        actor: email,
        action: "auth.login_failed",
        entity: "user",
        detail: { reason: error?.code ?? "invalid_credentials" },
      });
      if (error?.code === "email_not_confirmed") {
        return errorResponse("forbidden", "Confirm this email address before signing in", 403);
      }
      if (error?.status === 429) {
        return errorResponse(
          "too_many_attempts",
          "Too many login attempts. Wait a few minutes and try again.",
          429,
        );
      }
      return unauthorizedError("Email or password is incorrect");
    }

    const userId = data.user.id;
    const memberships = (await listUserMemberships(userId)).filter(
      (membership) => membership.orgStatus === "active",
    );
    const membership = orgSlug
      ? memberships.find(
          (entry) =>
            entry.orgSlug === orgSlug || entry.orgName.toLowerCase() === orgSlug.toLowerCase(),
        )
      : memberships[0];
    const context = await getSessionContext(userId, membership?.orgId ?? null);

    if (!context) {
      await supabase.auth.signOut().catch((signOutError) => {
        console.error("Could not sign out an account without a profile", signOutError);
      });
      await audit({
        orgId: null,
        actorId: userId,
        actor: data.user.email ?? email,
        action: "auth.login_failed",
        entity: "user",
        entityId: userId,
        detail: { reason: "missing_or_inactive_profile" },
      });
      return errorResponse(
        "forbidden",
        "This account has no active staff profile. Ask an administrator to create it.",
        403,
      );
    }
    if (!context.org && !context.platformAdmin) {
      await supabase.auth.signOut().catch((signOutError) => {
        console.error("Could not sign out an account without an organization", signOutError);
      });
      await audit({
        orgId: null,
        actorId: userId,
        actor: context.user.name,
        action: "auth.login_failed",
        entity: "user",
        entityId: userId,
        detail: { reason: "no_active_membership" },
      });
      return errorResponse(
        "forbidden",
        "This account has no active organization. Ask a platform administrator to restore access.",
        403,
      );
    }

    clearLoginFailures(throttleKey);
    const cookieStore = await cookies();
    cookieStore.delete(LEGACY_SESSION_COOKIE);
    if (context.org) {
      cookieStore.set(ACTIVE_ORG_COOKIE, context.org.id, activeOrgCookieOptions());
    } else {
      cookieStore.delete(ACTIVE_ORG_COOKIE);
    }

    try {
      await recordLogin(userId);
    } catch (recordError) {
      console.error("Could not record the login timestamp", recordError);
    }
    await audit({
      orgId: context.org?.id ?? null,
      actorId: userId,
      actor: context.user.name,
      action: "auth.login",
      entity: "user",
      entityId: userId,
      detail: { orgId: context.org?.id ?? null, method: "password" },
    });

    return NextResponse.json({
      ok: true,
      session: await sessionSummary(toAuthContext(context, data.user.email ?? null)),
      redirectTo: context.org ? "/" : "/superadmin",
    });
  } catch (error) {
    return jsonError(error);
  }
}
