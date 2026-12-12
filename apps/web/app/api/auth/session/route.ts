import { isAuthenticated } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return Response.json({ authenticated: await isAuthenticated(request) });
}
