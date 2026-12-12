import { createMovement, listMovements } from "@vis/db";
import {
  errorResponse,
  jsonError,
  movementInputSchema,
  movementTypeSchema,
  readJson,
  requireSession,
  validationError,
} from "../../../lib/http";

export const dynamic = "force-dynamic";

function optionalParam(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;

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

    let limit = 100;
    const rawLimit = optionalParam(url.searchParams.get("limit"));
    if (rawLimit !== undefined) {
      limit = Number(rawLimit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
        return errorResponse("invalid_input", "limit must be an integer between 1 and 500", 400);
      }
    }

    const movements = listMovements({
      type,
      productId: optionalParam(url.searchParams.get("productId")),
      from: optionalParam(url.searchParams.get("from")),
      to: optionalParam(url.searchParams.get("to")),
      limit,
    });
    return Response.json({ movements });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;

  const parsed = movementInputSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = createMovement({ ...parsed.data, createdBy: "Admin" });
    return Response.json(
      { movement: result.movement, ...(result.duplicate ? { duplicate: true } : {}) },
      { status: result.duplicate ? 200 : 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
