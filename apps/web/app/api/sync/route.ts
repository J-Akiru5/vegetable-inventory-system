import { AppError, createMovement, type SyncResult } from "@vis/db";
import {
  jsonError,
  movementInputSchema,
  readJson,
  requireAuth,
  syncBodySchema,
  validationError,
} from "../../../lib/http";

export const dynamic = "force-dynamic";

function syncFailure(
  idempotencyKey: string,
  status: SyncResult["status"],
  message: string,
): SyncResult {
  return { idempotencyKey, status, message };
}

async function processItem(raw: unknown, orgId: string, createdBy: string): Promise<SyncResult> {
  const parsed = movementInputSchema.safeParse(raw);
  if (!parsed.success) {
    const key =
      typeof raw === "object" && raw !== null && "idempotencyKey" in raw
        ? String((raw as { idempotencyKey?: unknown }).idempotencyKey ?? "")
        : "";
    const message = parsed.error.issues[0]?.message ?? "Invalid movement";
    return syncFailure(key, "error", message);
  }

  try {
    const result = await createMovement(orgId, { ...parsed.data, createdBy });
    return {
      idempotencyKey: parsed.data.idempotencyKey,
      status: result.duplicate ? "duplicate" : "synced",
      movement: result.movement,
    };
  } catch (error) {
    if (error instanceof AppError) {
      const conflict =
        error.code === "insufficient_stock" ||
        error.code === "conflict" ||
        error.code === "idempotency_reuse";
      return syncFailure(
        parsed.data.idempotencyKey,
        conflict ? "conflict" : "error",
        error.message,
      );
    }
    return syncFailure(parsed.data.idempotencyKey, "error", "Unexpected error");
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, "record_movements");
  if (!auth.ok) return auth.response;

  const parsed = syncBodySchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    return Response.json({
      results: await Promise.all(
        parsed.data.movements.map((item) =>
          processItem(item, auth.context.orgId as string, auth.context.userName),
        ),
      ),
      serverTime: new Date().toISOString(),
    });
  } catch (error) {
    return jsonError(error);
  }
}
