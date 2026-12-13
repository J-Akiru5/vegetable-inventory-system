import { getImportJob } from "@vis/db";
import { jsonError, requireAuth } from "../../../../lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/imports/[id] -> status, counts and the stored row issues. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(_request, "manage_catalog");
  if (!auth.ok) return auth.response;

  const { id } = await params;
  try {
    const job = await getImportJob(auth.context.orgId as string, id);
    return Response.json(job, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
