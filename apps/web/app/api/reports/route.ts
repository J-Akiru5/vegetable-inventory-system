import { getReports } from "@vis/db";
import { errorResponse, jsonError, requireSession } from "../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;

  const rawDays = new URL(request.url).searchParams.get("days");
  let days = 7;
  if (rawDays !== null && rawDays.trim() !== "") {
    days = Number(rawDays);
    if (!Number.isInteger(days) || days < 1 || days > 90) {
      return errorResponse("invalid_input", "days must be an integer between 1 and 90", 400);
    }
  }

  try {
    return Response.json(getReports(days));
  } catch (error) {
    return jsonError(error);
  }
}
