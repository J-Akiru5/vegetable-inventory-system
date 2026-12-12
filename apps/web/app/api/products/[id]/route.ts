import { getProduct, updateProduct } from "@vis/db";
import {
  jsonError,
  productPatchSchema,
  readJson,
  requireSession,
  validationError,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const denied = await requireSession(request);
  if (denied) return denied;

  const { id } = await context.params;
  try {
    return Response.json(getProduct(id));
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const denied = await requireSession(request);
  if (denied) return denied;

  const parsed = productPatchSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  const { id } = await context.params;
  try {
    return Response.json({ product: updateProduct(id, parsed.data) });
  } catch (error) {
    return jsonError(error);
  }
}
