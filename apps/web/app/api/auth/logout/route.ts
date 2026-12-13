import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ACTIVE_ORG_COOKIE, LEGACY_SESSION_COOKIE } from "../../../../lib/auth";
import { type AuthContext, getAuthContext, jsonError } from "../../../../lib/http";
import { audit } from "../../../../lib/supabase/audit";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    let context: AuthContext | null = null;
    try {
      context = await getAuthContext(request);
    } catch (error) {
      console.error("Could not read the session before sign-out", error);
    }
    try {
      const supabase = await createSupabaseServerClient();
      await supabase.auth.signOut();
    } catch (error) {
      console.error("Supabase sign-out failed; clearing local cookies anyway", error);
    }

    const cookieStore = await cookies();
    cookieStore.delete(ACTIVE_ORG_COOKIE);
    cookieStore.delete(LEGACY_SESSION_COOKIE);

    if (context) {
      await audit({
        orgId: context.orgId,
        actorId: context.userId,
        actor: context.userName,
        action: "auth.logout",
        entity: "user",
        entityId: context.userId,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
