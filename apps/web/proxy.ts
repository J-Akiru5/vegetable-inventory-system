import { type NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { isPublicPath, unauthenticatedDestination } from "@/lib/public-paths";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (await verifySessionToken(token)) return NextResponse.next();

  const destination = unauthenticatedDestination(pathname, request.nextUrl.search);
  return NextResponse.redirect(new URL(destination, request.url));
}

export const config = {
  matcher: [
    // Public landing images stay outside the session gate; every app page still runs through it.
    "/((?!api|_next/static|_next/image|landing/.*\\.png$|favicon.ico|icon.svg|icon-192.png|icon-512.png|manifest.webmanifest|sw.js).*)",
  ],
};
