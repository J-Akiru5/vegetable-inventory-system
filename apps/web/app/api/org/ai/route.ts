import { writeAudit } from "@vis/db";
import { listProvidersForScope, removeProvider, saveProvider } from "../../../../lib/ai/config";
import { PROVIDER_CATALOG } from "../../../../lib/ai/providers";
import {
  aiProviderSchema,
  jsonError,
  readJson,
  requireAuth,
  validationError,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request, "manage_ai");
  if (!auth.ok) return auth.response;
  try {
    return Response.json({
      ...(await listProvidersForScope(auth.context.orgId as string)),
      catalog: PROVIDER_CATALOG,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, "manage_ai");
  if (!auth.ok) return auth.response;
  const parsed = aiProviderSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  try {
    const provider = await saveProvider(auth.context.orgId as string, parsed.data);
    await writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "ai.provider.create",
      entity: "ai_provider",
      entityId: provider.id,
      detail: { provider: provider.provider, label: provider.label },
    });
    return Response.json({ provider }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request, "manage_ai");
  if (!auth.ok) return auth.response;
  const parsed = aiProviderSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  if (!parsed.data.id) {
    return Response.json(
      { error: { code: "invalid_input", message: "id is required" } },
      { status: 400 },
    );
  }
  try {
    const provider = await saveProvider(auth.context.orgId as string, parsed.data);
    await writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "ai.provider.update",
      entity: "ai_provider",
      entityId: provider.id,
      detail: { provider: provider.provider, label: provider.label },
    });
    return Response.json({ provider });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAuth(request, "manage_ai");
  if (!auth.ok) return auth.response;
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return Response.json(
      { error: { code: "invalid_input", message: "id is required" } },
      { status: 400 },
    );
  }
  try {
    await removeProvider(id, auth.context.orgId as string);
    await writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "ai.provider.delete",
      entity: "ai_provider",
      entityId: id,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
