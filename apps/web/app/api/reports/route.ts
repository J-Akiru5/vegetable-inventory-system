import { getReports } from "@vis/db";
import { errorResponse, jsonError, requireAuth } from "../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request, "view_reports");
  if (!auth.ok) return auth.response;

  const rawDays = new URL(request.url).searchParams.get("days");
  let days = 7;
  if (rawDays !== null && rawDays.trim() !== "") {
    days = Number(rawDays);
    if (!Number.isInteger(days) || days < 1 || days > 90) {
      return errorResponse("invalid_input", "days must be an integer between 1 and 90", 400);
    }
  }

  try {
    return Response.json(await getReports(auth.context.orgId as string, days));
  } catch (error) {
    return jsonError(error);
  }
}
