import type { AuthError } from "@supabase/supabase-js";
import { AppError } from "@vis/db";
import { createSupabaseAdminClient } from "./admin";

/**
 * Supabase Auth Admin API helpers. Every account is created confirmed so staff
 * can sign in immediately with the password issued by an owner or platform
 * administrator; no invitation email is sent.
 */

export interface AuthUserSummary {
  id: string;
  email: string | null;
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function adminError(error: AuthError, fallback: string): AppError {
  const code = error.code ?? "";
  if (code === "weak_password") {
    return new AppError("invalid_input", error.message || "Choose a stronger password", 400);
  }
  if (code === "invalid_email" || code === "email_address_invalid") {
    return new AppError("invalid_input", "Enter a valid email address", 400);
  }
  if (code === "user_not_found" || error.status === 404) {
    return new AppError("not_found", "That account no longer exists", 404);
  }
  if (
    code === "email_exists" ||
    code === "user_already_exists" ||
    code === "conflict" ||
    error.status === 409 ||
    error.status === 422
  ) {
    return new AppError("conflict", "That email already has a staff account", 409);
  }
  console.error("Supabase Auth Admin error", {
    code,
    status: error.status,
    message: error.message,
  });
  return new AppError("server_error", fallback, 500);
}

export async function createConfirmedAuthUser(input: {
  email: string;
  password: string;
  name: string;
  username: string;
}): Promise<AuthUserSummary> {
  const admin = createSupabaseAdminClient();
  const email = normalizeEmail(input.email);
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
    user_metadata: { name: input.name, username: input.username },
  });
  if (error) throw adminError(error, "Supabase could not create the account");
  if (!data.user) {
    throw new AppError("server_error", "Supabase did not return the new account", 500);
  }
  return { id: data.user.id, email: data.user.email ?? email };
}

export async function updateAuthUser(
  userId: string,
  patch: {
    email?: string;
    password?: string;
    isActive?: boolean;
    name?: string;
  },
): Promise<void> {
  const admin = createSupabaseAdminClient();
  const attributes: {
    email?: string;
    email_confirm?: boolean;
    password?: string;
    ban_duration?: string;
    user_metadata?: Record<string, unknown>;
  } = {};
  if (patch.email !== undefined) {
    attributes.email = normalizeEmail(patch.email);
    attributes.email_confirm = true;
  }
  if (patch.password !== undefined) attributes.password = patch.password;
  if (patch.isActive !== undefined) attributes.ban_duration = patch.isActive ? "none" : "876000h";
  if (patch.name !== undefined) attributes.user_metadata = { name: patch.name };

  const { error } = await admin.auth.admin.updateUserById(userId, attributes);
  if (error) throw adminError(error, "Supabase could not update the account");
}

/** Best-effort rollback when profile or membership creation fails. */
export async function deleteAuthUser(userId: string): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    await admin.auth.admin.deleteUser(userId);
  } catch (error) {
    console.error("Could not roll back the Supabase Auth user", { userId, error });
  }
}
