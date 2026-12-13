/**
 * Supabase configuration. The URL and anon key are safe to expose to the
 * browser (the anon key only reaches rows allowed by RLS). The service-role key
 * and the direct Postgres URL are server-only and must never be prefixed with
 * `NEXT_PUBLIC_`.
 */

export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
}

let cached: SupabasePublicEnv | null = null;

function firstDefined(...values: Array<string | undefined>): string {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return "";
}

/** Public connection values used by the cookie-bound server client and proxy. */
export function getSupabasePublicEnv(): SupabasePublicEnv {
  if (cached) return cached;
  const url = firstDefined(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_URL);
  const anonKey = firstDefined(
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    process.env.SUPABASE_ANON_KEY,
  );
  if (!url || !anonKey) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }
  cached = { url, anonKey };
  return cached;
}

/**
 * Server-only service-role key for the Admin API. Never import this into a
 * client component and never expose it in a response.
 */
export function getSupabaseServiceRoleKey(): string {
  const key = firstDefined(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!key) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is not configured; member and platform account management is unavailable.",
    );
  }
  return key;
}
