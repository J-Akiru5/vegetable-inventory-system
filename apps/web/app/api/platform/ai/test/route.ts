import { getOrganization } from "@vis/db";
import { testProvider } from "../../../../../lib/ai/config";
import {
  aiTestSchema,
  errorResponse,
  readJson,
  requirePlatformAdmin,
  validationError,
} from "../../../../../lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  const parsed = aiTestSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const orgId = url.searchParams.get("orgId")?.trim() || null;
  if (!id) return errorResponse("invalid_input", "id is required", 400);
  try {
    if (orgId) await getOrganization(orgId);
    const result = await testProvider(id, orgId);
    return Response.json(result);
  } catch (error) {
    return errorResponse(
      "provider_error",
      error instanceof Error ? error.message : "The provider test failed",
      502,
    );
  }
}
