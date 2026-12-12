import type { AiProviderKind } from "@vis/db";

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiRuntimeConfig {
  id: string;
  source: "organization" | "platform";
  provider: AiProviderKind;
  label: string;
  model: string;
  apiKey: string;
  baseUrl: string;
  params: Record<string, unknown>;
}

export interface AiCompletion {
  content: string;
  model: string;
  provider: AiProviderKind;
  label: string;
}

const DEFAULTS: Record<AiProviderKind, { model: string; baseUrl: string }> = {
  openai: { model: "gpt-4o-mini", baseUrl: "https://api.openai.com/v1" },
  "openai-compatible": { model: "gpt-4o-mini", baseUrl: "" },
  gemini: {
    model: "gemini-2.5-flash",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  },
  anthropic: { model: "claude-sonnet-4-5", baseUrl: "https://api.anthropic.com/v1" },
  "opencode-go": {
    model: "deepseek-v4.1-flash",
    baseUrl: "https://opencode.ai/inference/go/openai/v1",
  },
};

async function httpError(response: Response): Promise<Error> {
  const detail = await response.text().catch(() => "");
  let message = "";
  try {
    const parsed = JSON.parse(detail) as { error?: { message?: string } | string };
    message = typeof parsed.error === "string" ? parsed.error : (parsed.error?.message ?? "");
  } catch {
    message = detail.slice(0, 300);
  }
  return new Error(`${response.status} ${message || response.statusText}`.trim());
}

function openAiBody(config: AiRuntimeConfig, systemPrompt: string, messages: AiMessage[]) {
  return {
    model: config.model,
    messages: [
      { role: "system", content: systemPrompt },
      ...messages.map((message) => ({ role: message.role, content: message.content })),
    ],
  };
}

function chatCompletionsUrl(baseUrl: string): string {
  const base = baseUrl.replace(/\/$/, "");
  return base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
}

async function callOpenAi(
  config: AiRuntimeConfig,
  systemPrompt: string,
  messages: AiMessage[],
  headers: Record<string, string>,
): Promise<string> {
  const response = await fetch(chatCompletionsUrl(config.baseUrl), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(openAiBody(config, systemPrompt, messages)),
    signal: AbortSignal.timeout(60_000),
    redirect: "error",
  });
  if (!response.ok) throw await httpError(response);
  const data = (await response.json()) as {
    choices?: { message?: { content?: string | null } }[];
  };
  return data.choices?.[0]?.message?.content?.trim() ?? "";
}

async function callGemini(
  config: AiRuntimeConfig,
  systemPrompt: string,
  messages: AiMessage[],
): Promise<string> {
  const endpoint = `${config.baseUrl.replace(/\/$/, "")}/models/${encodeURIComponent(
    config.model,
  )}:generateContent`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": config.apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: messages.map((message) => ({
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content }],
      })),
    }),
    signal: AbortSignal.timeout(60_000),
    redirect: "error",
  });
  if (!response.ok) throw await httpError(response);
  const data = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  return (
    data.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim() ?? ""
  );
}

async function callAnthropic(
  config: AiRuntimeConfig,
  systemPrompt: string,
  messages: AiMessage[],
): Promise<string> {
  const response = await fetch(`${config.baseUrl.replace(/\/$/, "")}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 900,
      system: systemPrompt,
      messages: messages.map((message) => ({
        role: message.role,
        content: message.content,
      })),
    }),
    signal: AbortSignal.timeout(60_000),
    redirect: "error",
  });
  if (!response.ok) throw await httpError(response);
  const data = (await response.json()) as {
    content?: { type: string; text?: string }[];
  };
  return (
    data.content
      ?.map((part) => part.text ?? "")
      .join("")
      .trim() ?? ""
  );
}

export async function completeWithProvider(
  config: AiRuntimeConfig,
  systemPrompt: string,
  messages: AiMessage[],
): Promise<AiCompletion> {
  if (!config.apiKey) throw new Error("No API key configured");
  let content = "";
  switch (config.provider) {
    case "gemini":
      content = await callGemini(config, systemPrompt, messages);
      break;
    case "anthropic":
      content = await callAnthropic(config, systemPrompt, messages);
      break;
    case "opencode-go":
      content = await callOpenAi(config, systemPrompt, messages, {
        Authorization: `Bearer ${config.apiKey}`,
        "User-Agent": "vegetable-inventory/0.2.0",
        "x-opencode-session": config.id,
      });
      break;
    case "openai":
    case "openai-compatible":
      content = await callOpenAi(config, systemPrompt, messages, {
        Authorization: `Bearer ${config.apiKey}`,
        "User-Agent": "vegetable-inventory/0.2.0",
      });
      break;
  }
  if (!content) throw new Error("The provider returned an empty answer");
  return {
    content,
    model: config.model,
    provider: config.provider,
    label: config.label,
  };
}

export function defaultModel(provider: AiProviderKind): string {
  return DEFAULTS[provider].model;
}

export function defaultBaseUrl(provider: AiProviderKind): string {
  return DEFAULTS[provider].baseUrl;
}

export const PROVIDER_CATALOG: Array<{
  id: AiProviderKind;
  label: string;
  description: string;
  model: string;
  baseUrl: string;
  needsBaseUrl?: boolean;
}> = [
  {
    id: "openai",
    label: "OpenAI",
    description: "GPT models through the official chat-completions API.",
    model: DEFAULTS.openai.model,
    baseUrl: DEFAULTS.openai.baseUrl,
  },
  {
    id: "openai-compatible",
    label: "OpenAI-compatible",
    description: "DeepSeek, Groq, OpenRouter, Moonshot, a local gateway — any compatible endpoint.",
    model: DEFAULTS["openai-compatible"].model,
    baseUrl: "",
    needsBaseUrl: true,
  },
  {
    id: "gemini",
    label: "Google Gemini",
    description: "Gemini models through the Generative Language API.",
    model: DEFAULTS.gemini.model,
    baseUrl: DEFAULTS.gemini.baseUrl,
  },
  {
    id: "anthropic",
    label: "Anthropic",
    description: "Claude models through the Messages API.",
    model: DEFAULTS.anthropic.model,
    baseUrl: DEFAULTS.anthropic.baseUrl,
  },
  {
    id: "opencode-go",
    label: "OpenCode Go",
    description: "OpenCode's inference gateway, OpenAI-compatible with a session header.",
    model: DEFAULTS["opencode-go"].model,
    baseUrl: DEFAULTS["opencode-go"].baseUrl,
  },
];
