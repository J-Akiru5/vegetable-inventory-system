import { getHealth } from "@vis/db";
import { jsonError } from "../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(getHealth());
  } catch (error) {
    return jsonError(error);
  }
}
