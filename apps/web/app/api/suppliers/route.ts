import { createSupplier, listSuppliers } from "@vis/db";
import {
  jsonError,
  readJson,
  requireSession,
  supplierCreateSchema,
  validationError,
} from "../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    return Response.json({ suppliers: listSuppliers() });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;

  const parsed = supplierCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    return Response.json({ supplier: createSupplier(parsed.data) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
