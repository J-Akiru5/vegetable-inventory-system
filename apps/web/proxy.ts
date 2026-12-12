import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { isPublicPath, unauthenticatedDestination } from "@/lib/public-paths";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

let reportedConfigError = false;

const NO_STORE_HEADERS = ["cache-control", "expires", "pragma"];

function redirectWithCookies(destination: string, request: NextRequest, response: NextResponse) {
  const redirect = NextResponse.redirect(new URL(destination, request.url));
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  // An auth-cookie refresh must not be cached by a CDN or reverse proxy.
  for (const name of NO_STORE_HEADERS) {
    const value = response.headers.get(name);
    if (value) redirect.headers.set(name, value);
  }
  return redirect;
}

/**
 * Refresh the Supabase Auth session before a page renders and gate private
 * routes. `/welcome`, `/login` and `/offline` stay public. API routes are
 * excluded by the matcher and validate the session themselves.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  let response = NextResponse.next({ request });
  let signedIn = false;

  try {
    const { url, anonKey } = getSupabasePublicEnv();
    const supabase = createServerClient(url, anonKey, {
      cookieOptions: {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
      },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
          for (const [name, value] of Object.entries(headers)) {
            response.headers.set(name, value);
          }
        },
      },
    });
    // `getUser()` validates the token with Supabase Auth and rotates the
    // refresh cookies through setAll when the access token has expired.
    const { data, error } = await supabase.auth.getUser();
    signedIn = Boolean(data.user) && !error;
  } catch (error) {
    if (!reportedConfigError) {
      reportedConfigError = true;
      console.error("Supabase session refresh is unavailable", error);
    }
  }

  if (isPublicPath(pathname)) return response;
  if (signedIn) return response;

  const destination = unauthenticatedDestination(pathname, request.nextUrl.search);
  return redirectWithCookies(destination, request, response);
}

export const config = {
  matcher: [
    // Public landing images stay outside the session gate; every app page still runs through it.
    "/((?!api|_next/static|_next/image|landing/.*\\.png$|favicon.ico|icon.svg|icon-192.png|icon-512.png|manifest.webmanifest|sw.js).*)",
  ],
};
