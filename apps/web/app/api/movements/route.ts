import { createMovement, listMovementsPage, paginationMeta, writeAudit } from "@vis/db";
import {
  errorResponse,
  jsonError,
  movementInputSchema,
  movementTypeSchema,
  parseLegacyLimit,
  parsePageQuery,
  readJson,
  requireAuth,
  validationError,
} from "../../../lib/http";

export const dynamic = "force-dynamic";

function optionalParam(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export async function GET(request: Request) {
  const auth = await requireAuth(request, "view_movements");
  if (!auth.ok) return auth.response;

  try {
    const url = new URL(request.url);

    let type: ReturnType<typeof movementTypeSchema.parse> | undefined;
    const rawType = optionalParam(url.searchParams.get("type"));
    if (rawType && rawType !== "all") {
      const parsed = movementTypeSchema.safeParse(rawType);
      if (!parsed.success) {
        return errorResponse(
          "invalid_input",
          "type must be receive, issue, waste, adjust or return",
          400,
        );
      }
      type = parsed.data;
    }

    const filter = {
      type,
      productId: optionalParam(url.searchParams.get("productId")),
      from: optionalParam(url.searchParams.get("from")),
      to: optionalParam(url.searchParams.get("to")),
    };

    // New clients send page/pageSize. `limit` remains for export callers that
    // need a larger single window without walking pages.
    const usesPagination = url.searchParams.has("page") || url.searchParams.has("pageSize");
    const legacyLimit = usesPagination ? null : optionalParam(url.searchParams.get("limit"));
    const pageQuery = usesPagination
      ? parsePageQuery(url.searchParams)
      : { page: 1, pageSize: parseLegacyLimit(legacyLimit ?? null, 25, 500) };

    const result = await listMovementsPage(
      auth.context.orgId as string,
      filter,
      pageQuery,
      usesPagination ? 100 : 500,
    );
    return Response.json({
      movements: result.items,
      pagination: paginationMeta(result.total, result.page, result.pageSize),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, "record_movements");
  if (!auth.ok) return auth.response;

  const parsed = movementInputSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await createMovement(auth.context.orgId as string, {
      ...parsed.data,
      createdBy: auth.context.userName,
    });
    await writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: `movement.${parsed.data.type}`,
      entity: "movement",
      entityId: result.movement.id,
      detail: {
        productId: result.movement.productId,
        quantityMilli: result.movement.quantityMilli,
      },
    });
    return Response.json(
      { movement: result.movement, ...(result.duplicate ? { duplicate: true } : {}) },
      { status: result.duplicate ? 200 : 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
