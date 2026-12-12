import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "../../../../lib/auth";
import { jsonError } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 0,
      path: "/",
    });
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
