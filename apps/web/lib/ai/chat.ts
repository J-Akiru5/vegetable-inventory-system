import { resolveRuntimeChain } from "./config";
import { type AssistantLocale, contextAsText, loadStallContext, systemPrompt } from "./context";
import { localAnswer } from "./local";
import { type AiMessage, completeWithProvider } from "./providers";

export interface AssistantReply {
  content: string;
  provider: string;
  model: string | null;
  local: boolean;
  fallbackReason: "no_provider" | "provider_error" | null;
  notice: string | null;
}

export async function answerChat(input: {
  orgId: string;
  messages: AiMessage[];
  locale: AssistantLocale;
}): Promise<AssistantReply> {
  const context = loadStallContext(input.orgId);
  const turns = input.messages.slice(-12);
  const chain = resolveRuntimeChain(input.orgId);

  if (chain.length === 0) {
    return {
      content: localAnswer(context, turns.at(-1)?.content ?? "", input.locale),
      provider: "Local insights",
      model: null,
      local: true,
      fallbackReason: "no_provider",
      notice:
        "No AI provider key is configured. This answer was computed locally from your ledger.",
    };
  }

  const prompt = `${systemPrompt(input.locale)}\n\nSTALL DATA\n${contextAsText(context)}`;
  let lastError: unknown = null;
  for (const config of chain) {
    try {
      const completion = await completeWithProvider(config, prompt, turns);
      return {
        content: completion.content,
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

  return {
    content: localAnswer(context, turns.at(-1)?.content ?? "", input.locale),
    provider: "Local insights",
    model: null,
    local: true,
    fallbackReason: "provider_error",
    notice: lastError
      ? "The configured AI provider did not answer. This reply was computed locally from your ledger."
      : "No AI provider answered. This reply was computed locally from your ledger.",
  };
}
