import { listAuditPage, paginationMeta } from "@vis/db";
import { jsonError, parsePageQuery, requirePlatformAdmin } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const pageQuery = parsePageQuery(new URL(request.url).searchParams);
    const result = await listAuditPage(null, pageQuery);
    return Response.json({
      entries: result.items,
      pagination: paginationMeta(result.total, result.page, result.pageSize),
    });
  } catch (error) {
    return jsonError(error);
  }
}
