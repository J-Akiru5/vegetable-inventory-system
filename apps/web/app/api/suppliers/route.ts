import { createSupplier, listSuppliers } from "@vis/db";
import {
  jsonError,
  readJson,
  requireAuth,
  supplierCreateSchema,
  validationError,
} from "../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request, "view_inventory");
  if (!auth.ok) return auth.response;
  try {
    return Response.json({ suppliers: await listSuppliers(auth.context.orgId as string) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, "manage_suppliers");
  if (!auth.ok) return auth.response;

  const parsed = supplierCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    return Response.json(
      { supplier: await createSupplier(auth.context.orgId as string, parsed.data) },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
