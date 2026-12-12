/**
 * Authentication cookies.
 *
 * Sign-in is handled by Supabase Auth through `@supabase/ssr`; the auth cookies
 * (`sb-<project-ref>-auth-token*`) are managed by the Supabase client and are
 * HttpOnly, SameSite=Lax and refreshed by `proxy.ts`.
 *
 * `vis_org` only records the active organization. It is not an identity token:
 * every request re-reads the profile and membership from the database.
 */

export const ACTIVE_ORG_COOKIE = "vis_org";

/** Cookie from the retired custom PIN/HMAC session. Cleared on login/logout. */
export const LEGACY_SESSION_COOKIE = "vis_session";
