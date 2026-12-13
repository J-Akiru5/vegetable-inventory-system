import { createHash } from "node:crypto";
import { backupFilename, getBackupPayload } from "@vis/db";
import { errorResponse, jsonError, requireAuth } from "../../../../lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/exports/backup
 * A JSON recovery backup with a schema version, entity counts, org identity
 * and a SHA-256 checksum. No identities, credentials, idempotency responses or
 * environment values are included. Allowed for owner/admin/manager via
 * manage_settings or manage_catalog.
 */
export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;
  const permissions = auth.context.permissions;
  if (!permissions.includes("manage_settings") && !permissions.includes("manage_catalog")) {
    return errorResponse("forbidden", "Your role does not allow data backup", 403);
  }
  if (!auth.context.orgId) {
    return errorResponse("forbidden", "Choose an organization first", 403);
  }

  try {
    const payload = await getBackupPayload(auth.context.orgId, {
      generatedBy: auth.context.userName,
    });
    const body = `${JSON.stringify(payload, null, 2)}\n`;
    const bodyChecksum = createHash("sha256").update(body, "utf8").digest("hex");
    const date = payload.exportedAt.slice(0, 10);
    const filename = backupFilename(payload.org.slug, date);
    return new Response(body, {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "no-store",
        "x-backup-schema-version": String(payload.schemaVersion),
        "x-checksum-sha256": payload.checksum.value,
        "x-content-checksum-sha256": bodyChecksum,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
