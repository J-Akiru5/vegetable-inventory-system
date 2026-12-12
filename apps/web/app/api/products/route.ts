import { createProduct, listProducts } from "@vis/db";
import {
  errorResponse,
  jsonError,
  productCreateSchema,
  readJson,
  requireAuth,
  stockStatusSchema,
  validationError,
} from "../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request, "view_inventory");
  if (!auth.ok) return auth.response;

  try {
    const url = new URL(request.url);
    const status = stockStatusSchema.safeParse(url.searchParams.get("status") ?? "all");
    if (!status.success) {
      return errorResponse("invalid_input", "status must be one of all, ok, low, out", 400);
    }
    const products = listProducts(auth.context.orgId as string, {
      q: url.searchParams.get("q")?.trim() || undefined,
      category: url.searchParams.get("category")?.trim() || undefined,
      status: status.data,
    });
    return Response.json({ products });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, "manage_catalog");
  if (!auth.ok) return auth.response;

  const parsed = productCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    const product = createProduct(auth.context.orgId as string, parsed.data);
    return Response.json({ product }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
