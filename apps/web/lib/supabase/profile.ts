import type { PostgrestError } from "@supabase/supabase-js";
import { AppError, type PlatformUser } from "@vis/db";
import { createSupabaseAdminClient } from "./admin";
import { normalizeEmail } from "./auth-users";

/**
 * `public.users` is the application profile keyed by the Supabase Auth user id.
 * Passwords never live here; Supabase Auth owns credentials.
 *
 * Profile writes go through the service-role client because account creation
 * and platform administration are privileged operations. Reads used by the
 * session flow go through the async repository layer.
 */

interface ProfileRow {
  id: string;
  username: string;
  email: string | null;
  name: string;
  is_active: number;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapProfile(row: ProfileRow): PlatformUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    name: row.name,
    isActive: row.is_active === 1,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function profileError(error: PostgrestError): AppError {
  if (error.code === "23505") {
    const target = `${error.details ?? ""} ${error.message ?? ""}`.toLowerCase();
    if (target.includes("username")) {
      return new AppError("conflict", "That username is already taken", 409);
    }
    return new AppError("conflict", "That email already belongs to another profile", 409);
  }
  if (error.code === "23503") {
    return new AppError("not_found", "The account or organization no longer exists", 404);
  }
  console.error("Supabase profile error", {
    code: error.code,
    message: error.message,
    details: error.details,
  });
  return new AppError("server_error", "The profile could not be saved", 500);
}

export interface ProfileInput {
  id: string;
  username: string;
  name: string;
  email: string;
}

export async function insertProfile(input: ProfileInput): Promise<PlatformUser> {
  const admin = createSupabaseAdminClient();
  const at = new Date().toISOString();
  const { data, error } = await admin
    .from("users")
    .insert({
      id: input.id,
      username: input.username.trim().toLowerCase(),
      email: normalizeEmail(input.email),
      name: input.name.trim(),
      is_active: 1,
      created_at: at,
      updated_at: at,
    })
    .select("*")
    .single();
  if (error) throw profileError(error);
  if (!data) throw new AppError("server_error", "The profile could not be created", 500);
  return mapProfile(data as ProfileRow);
}

export interface ProfilePatch {
  name?: string;
  email?: string | null;
  isActive?: boolean;
}

export async function updateProfile(
  userId: string,
  patch: ProfilePatch,
): Promise<PlatformUser | undefined> {
  const fields: Record<string, string | number | null> = {
    updated_at: new Date().toISOString(),
  };
  if (patch.name !== undefined) fields.name = patch.name.trim();
  if (patch.email !== undefined) {
    fields.email = patch.email === null ? null : normalizeEmail(patch.email);
  }
  if (patch.isActive !== undefined) fields.is_active = patch.isActive ? 1 : 0;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("users")
    .update(fields)
    .eq("id", userId)
    .select("*")
    .maybeSingle();
  if (error) throw profileError(error);
  return data ? mapProfile(data as ProfileRow) : undefined;
}

/** Restore the previous profile values after a failed auth update. */
export async function restoreProfile(userId: string, previous: PlatformUser): Promise<void> {
  try {
    await updateProfile(userId, {
      name: previous.name,
      email: previous.email,
      isActive: previous.isActive,
    });
  } catch (error) {
    console.error("Could not restore the profile after a failed auth update", { userId, error });
  }
}
