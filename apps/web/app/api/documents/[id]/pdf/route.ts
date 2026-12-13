import { getDocument } from "@vis/db";
import { documentPdfFilename, parsePaperFormat } from "../../../../../lib/documents/format";
import { buildDocumentPdf } from "../../../../../lib/documents/pdf";
import { jsonError, requireAuth } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Downloadable PDF from the stored snapshot. No Chromium/Puppeteer and no
 * headless browser; pdf-lib embeds a standard font. The file name is the exact
 * document number.
 */
export async function GET(request: Request, context: RouteContext) {
  const auth = await requireAuth(request, "view_movements");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const url = new URL(request.url);
  const format = parsePaperFormat(url.searchParams.get("format"));

  try {
    const document = await getDocument(auth.context.orgId as string, id);
    const bytes = await buildDocumentPdf(document.snapshot, {
      format,
      status: document.status,
      copyNumber: document.reprintCount,
    });
    const filename = documentPdfFilename(document.number);
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    const body = new Blob([buffer], { type: "application/pdf" });
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(body.size),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Document-Number": document.number,
        "X-Content-Hash": document.contentHash,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
