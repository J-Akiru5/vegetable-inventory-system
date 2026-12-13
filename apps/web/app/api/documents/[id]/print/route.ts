import { recordDocumentPrinted } from "@vis/db";
import { paperFormatSchema } from "../../../../../lib/documents/schemas";
import { readJson, requireAuth } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Audit-only endpoint called when the print view's Print button is used.
 * Printing itself happens in the browser; no PDF or print job is created here.
 */
export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAuth(request, "record_movements");
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const queryFormat = paperFormatSchema.safeParse(url.searchParams.get("format"));
  const raw = (await readJson(request)) as { format?: unknown } | undefined;
  const bodyFormat = paperFormatSchema.safeParse(raw?.format);
  const format = queryFormat.success
    ? queryFormat.data
    : bodyFormat.success
      ? bodyFormat.data
      : "a4";

  const { id } = await context.params;
  await recordDocumentPrinted(auth.context.orgId as string, id, auth.context.userName, format);
  return Response.json({ ok: true });
}
