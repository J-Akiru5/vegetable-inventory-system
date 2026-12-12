import { getSettings, updateSettings } from "@vis/db";
import {
  errorResponse,
  jsonError,
  readJson,
  requireSession,
  SETTINGS_KEYS,
  settingsPutSchema,
  validationError,
} from "../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    return Response.json({ settings: getSettings() });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;

  const parsed = settingsPutSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  const unknownKeys = Object.keys(parsed.data.settings).filter((key) => !SETTINGS_KEYS.has(key));
  if (unknownKeys.length > 0) {
    return errorResponse("invalid_input", `Unknown setting: ${unknownKeys.join(", ")}`, 400, {
      allowedKeys: [...SETTINGS_KEYS],
    });
  }

  try {
    return Response.json({ settings: updateSettings(parsed.data.settings) });
  } catch (error) {
    return jsonError(error);
  }
}
