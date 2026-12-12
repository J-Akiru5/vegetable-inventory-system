import { NextResponse } from "next/server";
import { checkPin, createSessionToken, SESSION_COOKIE } from "../../../../lib/auth";
import {
  jsonError,
  loginSchema,
  readJson,
  unauthorizedError,
  validationError,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";

const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export async function POST(request: Request) {
  try {
    const parsed = loginSchema.safeParse(await readJson(request));
    if (!parsed.success) return validationError(parsed.error);
    if (!checkPin(parsed.data.pin)) return unauthorizedError("Incorrect PIN");

    const token = await createSessionToken();
    const response = NextResponse.json({ ok: true, user: { name: "Admin" } });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: SESSION_MAX_AGE_SECONDS,
      path: "/",
    });
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
