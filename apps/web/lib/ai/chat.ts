import {
  ASSISTANT_ACTION_PROMPT,
  type AssistantAction,
  localActionsForMessage,
  parseAssistantReply,
} from "./actions";
import { resolveRuntimeChain } from "./config";
import { type AssistantLocale, contextAsText, loadStallContext, systemPrompt } from "./context";
import { localActionReply, localAnswer } from "./local";
import { type AiMessage, completeWithProvider } from "./providers";

export interface AssistantReply {
  content: string;
  actions: AssistantAction[];
  provider: string;
  model: string | null;
  local: boolean;
  fallbackReason: "no_provider" | "provider_error" | null;
  notice: string | null;
}

async function localReply(
  input: {
    orgId: string;
    message: string;
    locale: AssistantLocale;
  },
  fallbackReason: "no_provider" | "provider_error",
  notice: string,
): Promise<AssistantReply> {
  const context = await loadStallContext(input.orgId);
  const actions = localActionsForMessage(input.message);
  return {
    content:
      actions.length > 0
        ? localActionReply(actions, input.locale)
        : localAnswer(context, input.message, input.locale),
    actions,
    provider: "Local insights",
    model: null,
    local: true,
    fallbackReason,
    notice,
  };
}

export async function answerChat(input: {
  orgId: string;
  messages: AiMessage[];
  locale: AssistantLocale;
}): Promise<AssistantReply> {
  const turns = input.messages.slice(-12);
  const message = turns.at(-1)?.content ?? "";
  const chain = await resolveRuntimeChain(input.orgId);

  if (chain.length === 0) {
    return localReply(
      { orgId: input.orgId, message, locale: input.locale },
      "no_provider",
      "No AI provider key is configured. This answer was computed locally from your ledger.",
    );
  }

  const context = await loadStallContext(input.orgId);
  const prompt = `${systemPrompt(input.locale)}\n\n${ASSISTANT_ACTION_PROMPT}\n\nSTALL DATA\n${contextAsText(context)}`;
  let lastError: unknown = null;
  for (const config of chain) {
    try {
      const completion = await completeWithProvider(config, prompt, turns);
      const parsed = parseAssistantReply(completion.content);
      return {
        content:
          parsed.content ||
          (parsed.actions.length > 0
            ? localActionReply(parsed.actions, input.locale)
            : completion.content),
        actions: parsed.actions,
        provider: completion.label,
        model: completion.model,
        local: false,
        fallbackReason: null,
        notice: null,
      };
    } catch (error) {
      lastError = error;
      console.warn(
        `[assistant] ${config.provider}/${config.label} failed`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  return localReply(
    { orgId: input.orgId, message, locale: input.locale },
    "provider_error",
    lastError
      ? "The configured AI provider did not answer. This reply was computed locally from your ledger."
      : "No AI provider answered. This reply was computed locally from your ledger.",
  );
}
