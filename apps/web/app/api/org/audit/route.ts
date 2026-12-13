import { listAuditPage, paginationMeta } from "@vis/db";
import { jsonError, parseLegacyLimit, parsePageQuery, requireAuth } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request, "manage_settings");
  if (!auth.ok) return auth.response;
  try {
    const params = new URL(request.url).searchParams;
    const usesPagination = params.has("page") || params.has("pageSize");
    const pageQuery = usesPagination
      ? parsePageQuery(params)
      : { page: 1, pageSize: parseLegacyLimit(params.get("limit"), 25, 200) };
    const result = await listAuditPage(auth.context.orgId as string, pageQuery);
    return Response.json({
      entries: result.items,
      pagination: paginationMeta(result.total, result.page, result.pageSize),
    });
  } catch (error) {
    return jsonError(error);
  }
}
