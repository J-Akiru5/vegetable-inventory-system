import { getCatalog } from "@vis/db";
import { jsonError, requireSession } from "../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    return Response.json(getCatalog());
  } catch (error) {
    return jsonError(error);
  }
}
