import { writeAudit } from "@vis/db";
import { answerChat } from "../../../../lib/ai/chat";
import {
  aiChatSchema,
  jsonError,
  readJson,
  requireAuth,
  validationError,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = await requireAuth(request, "use_ai");
  if (!auth.ok) return auth.response;

  const parsed = aiChatSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    const reply = await answerChat({
      orgId: auth.context.orgId as string,
      messages: parsed.data.messages,
      locale: parsed.data.locale ?? "en",
    });
    await writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "assistant.chat",
      entity: "assistant",
      detail: { provider: reply.provider, local: reply.local, actions: reply.actions.length },
    });
    return Response.json(reply);
  } catch (error) {
    return jsonError(error);
  }
}
