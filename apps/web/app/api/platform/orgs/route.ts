import { createOrganization, listOrganizations, updateOrganization, writeAudit } from "@vis/db";
import {
  jsonError,
  orgCreateSchema,
  platformOrgPatchSchema,
  readJson,
  requirePlatformAdmin,
  validationError,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    return Response.json({ organizations: await listOrganizations(true) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  const parsed = orgCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  try {
    const organization = await createOrganization(parsed.data);
    await writeAudit({
      orgId: organization.id,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "platform.org.create",
      entity: "organization",
      entityId: organization.id,
      detail: { name: organization.name, plan: organization.plan },
    });
    return Response.json({ organization }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  const parsed = platformOrgPatchSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  const { id, ...patch } = parsed.data;
  try {
    const organization = await updateOrganization(id, patch);
    await writeAudit({
      orgId: organization.id,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "platform.org.update",
      entity: "organization",
      entityId: organization.id,
      detail: patch,
    });
    return Response.json({ organization });
  } catch (error) {
    return jsonError(error);
  }
}
