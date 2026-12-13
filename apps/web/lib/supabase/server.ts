import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabasePublicEnv } from "./env";

/**
 * Cookie-bound Supabase client for route handlers, server actions and server
 * components. `getUser()` validates the access token with Supabase Auth and
 * refreshes it when needed; refreshed cookies are written through Next's cookie
 * store so the next request sees the new session.
 */
export async function createSupabaseServerClient() {
  const { url, anonKey } = getSupabasePublicEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    // No browser Supabase client is used; keeping the auth cookies HttpOnly
    // prevents script access to the access/refresh tokens.
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server components cannot mutate cookies. The proxy refreshes the
          // session before the render, so ignoring this is safe there.
        }
      },
    },
  });
}

export interface ActiveOrgCookieOptions {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
}

/** Shared options for the active-organization cookie. */
export function activeOrgCookieOptions(): ActiveOrgCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  };
}
