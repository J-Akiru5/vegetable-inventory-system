import { getSettings, updateSettings, writeAudit } from "@vis/db";
import {
  errorResponse,
  jsonError,
  readJson,
  requireAuth,
  SETTINGS_KEYS,
  settingsPutSchema,
  validationError,
} from "../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request, "view_dashboard");
  if (!auth.ok) return auth.response;
  try {
    return Response.json({ settings: await getSettings(auth.context.orgId as string) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  const auth = await requireAuth(request, "manage_settings");
  if (!auth.ok) return auth.response;

  const parsed = settingsPutSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  const unknownKeys = Object.keys(parsed.data.settings).filter((key) => !SETTINGS_KEYS.has(key));
  if (unknownKeys.length > 0) {
    return errorResponse("invalid_input", `Unknown setting: ${unknownKeys.join(", ")}`, 400, {
      allowedKeys: [...SETTINGS_KEYS],
    });
  }

  try {
    const settings = await updateSettings(auth.context.orgId as string, parsed.data.settings);
    await writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "settings.update",
      entity: "organization",
      entityId: auth.context.orgId,
      detail: { keys: Object.keys(parsed.data.settings) },
    });
    return Response.json({ settings });
  } catch (error) {
    return jsonError(error);
  }
}
