import { getAuthContext, sessionSummary } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const context = await getAuthContext(request);
  if (!context) return Response.json({ authenticated: false });
  return Response.json(await sessionSummary(context));
}
