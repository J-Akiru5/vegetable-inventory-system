import { getProduct, updateProduct } from "@vis/db";
import {
  jsonError,
  productPatchSchema,
  readJson,
  requireAuth,
  validationError,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireAuth(request, "view_inventory");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  try {
    return Response.json(await getProduct(auth.context.orgId as string, id));
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireAuth(request, "manage_catalog");
  if (!auth.ok) return auth.response;

  const parsed = productPatchSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  const { id } = await context.params;
  try {
    return Response.json({
      product: await updateProduct(auth.context.orgId as string, id, parsed.data),
    });
  } catch (error) {
    return jsonError(error);
  }
}
