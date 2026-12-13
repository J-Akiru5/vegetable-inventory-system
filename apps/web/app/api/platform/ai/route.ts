import { getOrganization, listAiProviderConfigs, writeAudit } from "@vis/db";
import { listProvidersForScope, removeProvider, saveProvider } from "../../../../lib/ai/config";
import { secretStorageKind } from "../../../../lib/ai/crypto";
import { PROVIDER_CATALOG } from "../../../../lib/ai/providers";
import {
  aiProviderSchema,
  errorResponse,
  jsonError,
  readJson,
  requirePlatformAdmin,
  validationError,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";

function scopeFrom(request: Request): string | null {
  const value = new URL(request.url).searchParams.get("orgId");
  return value?.trim() || null;
}

export async function GET(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const orgId = scopeFrom(request);
    if (orgId) {
      const organization = await getOrganization(orgId);
      return Response.json({
        ...(await listProvidersForScope(orgId)),
        organization,
        catalog: PROVIDER_CATALOG,
        scope: { type: "organization", orgId, name: organization.name },
      });
    }
    return Response.json({
      organization: [],
      platform: await listAiProviderConfigs(null),
      secretStorage: secretStorageKind(),
      catalog: PROVIDER_CATALOG,
      scope: { type: "platform" },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  const parsed = aiProviderSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  const orgId = parsed.data.orgId?.trim() || null;
  try {
    if (orgId) await getOrganization(orgId);
    const provider = await saveProvider(orgId, parsed.data);
    await writeAudit({
      orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "platform.ai.create",
      entity: "ai_provider",
      entityId: provider.id,
      detail: { provider: provider.provider, label: provider.label, orgId },
    });
    return Response.json({ provider }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  const parsed = aiProviderSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  if (!parsed.data.id) {
    return errorResponse("invalid_input", "id is required", 400);
  }
  const orgId = parsed.data.orgId?.trim() || null;
  try {
    if (orgId) await getOrganization(orgId);
    const provider = await saveProvider(orgId, parsed.data);
    await writeAudit({
      orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "platform.ai.update",
      entity: "ai_provider",
      entityId: provider.id,
      detail: { provider: provider.provider, label: provider.label, orgId },
    });
    return Response.json({ provider });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const orgId = url.searchParams.get("orgId")?.trim() || null;
  if (!id) return errorResponse("invalid_input", "id is required", 400);
  try {
    await removeProvider(id, orgId);
    await writeAudit({
      orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "platform.ai.delete",
      entity: "ai_provider",
      entityId: id,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
