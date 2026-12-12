import { createProduct, listProducts } from "@vis/db";
import {
  errorResponse,
  jsonError,
  productCreateSchema,
  readJson,
  requireSession,
  stockStatusSchema,
  validationError,
} from "../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;

  try {
    const url = new URL(request.url);
    const status = stockStatusSchema.safeParse(url.searchParams.get("status") ?? "all");
    if (!status.success) {
      return errorResponse("invalid_input", "status must be one of all, ok, low, out", 400);
    }
    const products = listProducts({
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
  const denied = await requireSession(request);
  if (denied) return denied;

  const parsed = productCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    const product = createProduct(parsed.data);
    return Response.json({ product }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
