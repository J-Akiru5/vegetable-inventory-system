import { getSessionContext } from "@vis/db";
import { NextResponse } from "next/server";
import {
  errorResponse,
  jsonError,
  profileSchema,
  readJson,
  requireAuth,
  sessionSummary,
  toAuthContext,
  unauthorizedError,
  validationError,
} from "../../../../lib/http";
import { audit } from "../../../../lib/supabase/audit";
import { normalizeEmail, updateAuthUser } from "../../../../lib/supabase/auth-users";
import { updateProfile } from "../../../../lib/supabase/profile";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  const parsed = profileSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  const { currentPassword, newPassword, name, email } = parsed.data;

  const profileEmail = auth.context.email?.trim().toLowerCase() ?? "";
  const nextEmail = email === undefined ? undefined : normalizeEmail(email);
  const wantsEmailChange = nextEmail !== undefined && nextEmail !== profileEmail;

  if (wantsEmailChange && !currentPassword) {
    return errorResponse(
      "invalid_input",
      "Enter your current password before changing your sign-in email",
      400,
    );
  }

  try {
    const supabase = await createSupabaseServerClient();

    // Supabase Auth does not require the current password when a session
    // exists. The app verifies it whenever it is supplied (and always for an
    // email change) so a stolen session alone cannot rotate credentials.
    if (currentPassword) {
      const signInEmail = auth.context.authEmail ?? auth.context.email;
      if (!signInEmail) {
        return errorResponse("invalid_input", "This account has no sign-in email", 400);
      }
      const { error } = await supabase.auth.signInWithPassword({
        email: signInEmail,
        password: currentPassword,
      });
      if (error) {
        await audit({
          orgId: auth.context.orgId,
          actorId: auth.context.userId,
          actor: auth.context.userName,
          action: "auth.password_change_failed",
          entity: "user",
          entityId: auth.context.userId,
          detail: { reason: "current_password" },
        });
        return unauthorizedError("Current password is incorrect");
      }
    }

    if (newPassword) {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        if (error.code === "same_password") {
          return errorResponse(
            "invalid_input",
            "Choose a password different from the current one",
            400,
          );
        }
        if (error.code === "weak_password") {
          return errorResponse("invalid_input", error.message, 400);
        }
        console.error("Supabase password update failed", error);
        return errorResponse("server_error", "The password could not be updated", 500);
      }
      await audit({
        orgId: auth.context.orgId,
        actorId: auth.context.userId,
        actor: auth.context.userName,
        action: "auth.password_change",
        entity: "user",
        entityId: auth.context.userId,
      });
    }

    if (wantsEmailChange && nextEmail) {
      const previousEmail = auth.context.email;
      await updateProfile(auth.context.userId, { email: nextEmail });
      try {
        await updateAuthUser(auth.context.userId, { email: nextEmail });
      } catch (error) {
        // Keep the profile and the Supabase Auth email consistent.
        await updateProfile(auth.context.userId, { email: previousEmail }).catch((restoreError) => {
          console.error("Could not restore the profile email", restoreError);
        });
        throw error;
      }
      await audit({
        orgId: auth.context.orgId,
        actorId: auth.context.userId,
        actor: auth.context.userName,
        action: "auth.email_change",
        entity: "user",
        entityId: auth.context.userId,
      });
    }

    if (name !== undefined) {
      await updateProfile(auth.context.userId, { name });
      await audit({
        orgId: auth.context.orgId,
        actorId: auth.context.userId,
        actor: auth.context.userName,
        action: "auth.profile_update",
        entity: "user",
        entityId: auth.context.userId,
        detail: { name },
      });
    }

    const context = await getSessionContext(auth.context.userId, auth.context.orgId);
    if (!context) return unauthorizedError("The account could not be reloaded");

    const authEmail = wantsEmailChange && nextEmail ? nextEmail : auth.context.authEmail;
    return NextResponse.json({
      ok: true,
      session: await sessionSummary(toAuthContext(context, authEmail)),
    });
  } catch (error) {
    return jsonError(error);
  }
}
