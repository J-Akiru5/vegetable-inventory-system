import { listAudit } from "@vis/db";
import { jsonError, requireAuth } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request, "manage_settings");
  if (!auth.ok) return auth.response;
  try {
    const raw = new URL(request.url).searchParams.get("limit");
    const limit = raw ? Math.min(200, Math.max(1, Number.parseInt(raw, 10) || 50)) : 50;
    return Response.json({ entries: listAudit(auth.context.orgId as string, limit) });
  } catch (error) {
    return jsonError(error);
  }
}
