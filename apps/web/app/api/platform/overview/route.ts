import { getPlatformOverview } from "@vis/db";
import { jsonError, requirePlatformAdmin } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    return Response.json(await getPlatformOverview());
  } catch (error) {
    return jsonError(error);
  }
}
