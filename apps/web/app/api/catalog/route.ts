import { getCatalog } from "@vis/db";
import { jsonError, requireAuth } from "../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request, "view_inventory");
  if (!auth.ok) return auth.response;
  try {
    return Response.json(await getCatalog(auth.context.orgId as string));
  } catch (error) {
    return jsonError(error);
  }
}
