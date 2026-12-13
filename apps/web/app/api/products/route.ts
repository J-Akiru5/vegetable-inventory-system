import {
  createProduct,
  listProductCategories,
  listProducts,
  listProductsPage,
  paginationMeta,
} from "@vis/db";
import {
  errorResponse,
  jsonError,
  parsePageQuery,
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
    const orgId = auth.context.orgId as string;
    const filter = {
      q: url.searchParams.get("q")?.trim() || undefined,
      category: url.searchParams.get("category")?.trim() || undefined,
      status: status.data,
    };

    // Selectors and worklists (receive, reorder, CSV) ask for the complete set
    // explicitly; every rendered list uses page/pageSize.
    if (url.searchParams.get("all") === "1") {
      const products = await listProducts(orgId, filter);
      return Response.json({
        products,
        categories: await listProductCategories(orgId),
        filteredValueCentavos: products.reduce((sum, product) => sum + product.valueCentavos, 0),
      });
    }

    const pageQuery = parsePageQuery(url.searchParams);
    const result = await listProductsPage(orgId, filter, pageQuery);
    return Response.json({
      products: result.items,
      pagination: paginationMeta(result.total, result.page, result.pageSize),
      categories: result.categories,
      filteredValueCentavos: result.filteredValueCentavos,
    });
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
    const product = await createProduct(auth.context.orgId as string, parsed.data);
    return Response.json({ product }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
