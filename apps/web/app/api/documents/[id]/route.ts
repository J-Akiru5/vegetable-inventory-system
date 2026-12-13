import { getDocument } from "@vis/db";
import { jsonError, requireAuth } from "../../../../lib/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireAuth(request, "view_movements");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  try {
    return Response.json({
      document: await getDocument(auth.context.orgId as string, id),
    });
  } catch (error) {
    return jsonError(error);
  }
}
