import { testProvider } from "../../../../../lib/ai/config";
import {
  aiTestSchema,
  errorResponse,
  readJson,
  requireAuth,
  validationError,
} from "../../../../../lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = await requireAuth(request, "manage_ai");
  if (!auth.ok) return auth.response;
  const parsed = aiTestSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return errorResponse("invalid_input", "id is required", 400);
  try {
    return Response.json(await testProvider(id, auth.context.orgId as string));
  } catch (error) {
    return errorResponse(
      "provider_error",
      error instanceof Error ? error.message : "The provider test failed",
      502,
    );
  }
}
