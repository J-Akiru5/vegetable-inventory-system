import {
  type AiProviderConfig,
  type AiProviderKind,
  deleteAiProviderConfig,
  getAiProviderConfig,
  getAiProviderSecretRow,
  listAiProviderConfigs,
  listAiRuntimeConfigs,
  saveAiProviderConfig,
} from "@vis/db";
import { decryptApiKey, encryptApiKey, secretStorageKind } from "./crypto";
import {
  type AiRuntimeConfig,
  completeWithProvider,
  defaultBaseUrl,
  defaultModel,
} from "./providers";

const DEFAULT_ENV: Record<AiProviderKind, string> = {
  openai: "OPENAI_API_KEY",
  "openai-compatible": "OPENAI_COMPATIBLE_API_KEY",
  gemini: "GEMINI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  "opencode-go": "OPENCODE_GO_API_KEY",
};

export interface ProviderLists {
  organization: AiProviderConfig[];
  platform: AiProviderConfig[];
  secretStorage: ReturnType<typeof secretStorageKind>;
}

export function listProvidersForScope(orgId: string): ProviderLists {
  return {
    organization: listAiProviderConfigs(orgId),
    platform: listAiProviderConfigs(null),
    secretStorage: secretStorageKind(),
  };
}

/**
 * Organization rows first, then platform rows. A row without a usable key is
 * skipped rather than failing the whole chain; the caller can then fall back to
 * local, data-grounded answers.
 */
export function resolveRuntimeChain(orgId: string): AiRuntimeConfig[] {
  const rows = listAiRuntimeConfigs(orgId);
  const chain: AiRuntimeConfig[] = [];
  for (const row of rows) {
    let apiKey = row.apiKeyCiphertext
      ? decryptApiKey({
          provider: row.provider,
          ciphertext: row.apiKeyCiphertext,
          iv: row.apiKeyIv,
          tag: row.apiKeyTag,
          version: row.apiKeyVersion,
        })
      : null;
    if (!apiKey) {
      const envName = row.apiKeyEnv || DEFAULT_ENV[row.provider];
      apiKey = process.env[envName]?.trim() || null;
    }
    if (!apiKey) continue;
    chain.push({
      id: row.id,
      source: row.orgId ? "organization" : "platform",
      provider: row.provider,
      label: row.label,
      model: row.model || defaultModel(row.provider),
      apiKey,
      baseUrl: row.baseUrl || defaultBaseUrl(row.provider),
      params: row.params,
    });
  }
  return chain;
}

export function saveProvider(
  orgId: string | null,
  input: {
    id?: string;
    provider: AiProviderKind;
    label?: string;
    baseUrl?: string | null;
    model?: string | null;
    apiKeyEnv?: string | null;
    apiKey?: string;
    clearKey?: boolean;
    enabled?: boolean;
    priority?: number;
    params?: Record<string, unknown>;
  },
): AiProviderConfig {
  const existing = input.id ? getAiProviderConfig(input.id, orgId) : undefined;
  if (input.id && !existing) {
    throw new Error("AI provider not found");
  }
  const key = input.apiKey?.trim()
    ? encryptApiKey(input.provider, input.apiKey.trim())
    : input.clearKey
      ? null
      : undefined;
  return saveAiProviderConfig(orgId, {
    id: input.id,
    provider: input.provider,
    label: input.label ?? existing?.label,
    baseUrl: input.baseUrl === undefined ? existing?.baseUrl : input.baseUrl,
    model: input.model === undefined ? existing?.model : input.model,
    apiKeyEnv: input.apiKeyEnv === undefined ? existing?.apiKeyEnv : input.apiKeyEnv,
    enabled: input.enabled === undefined ? existing?.enabled : input.enabled,
    priority: input.priority === undefined ? existing?.priority : input.priority,
    params: input.params === undefined ? existing?.params : input.params,
    key,
  });
}

export function removeProvider(id: string, orgId: string | null): void {
  deleteAiProviderConfig(id, orgId);
}

export function providerById(id: string, orgId: string | null): AiProviderConfig | undefined {
  return getAiProviderConfig(id, orgId);
}

export async function testProvider(
  id: string,
  orgId: string | null,
): Promise<{ ok: boolean; reply: string; provider: string; model: string }> {
  const row = getAiProviderSecretRow(id, orgId);
  if (!row) throw new Error("AI provider not found");
  let apiKey = row.apiKeyCiphertext
    ? decryptApiKey({
        provider: row.provider,
        ciphertext: row.apiKeyCiphertext,
        iv: row.apiKeyIv,
        tag: row.apiKeyTag,
        version: row.apiKeyVersion,
      })
    : null;
  if (!apiKey) {
    const envName = row.apiKeyEnv || DEFAULT_ENV[row.provider];
    apiKey = process.env[envName]?.trim() || null;
  }
  if (!apiKey) throw new Error("This provider has no API key or environment variable");
  const runtime: AiRuntimeConfig = {
    id: row.id,
    source: row.orgId ? "organization" : "platform",
    provider: row.provider,
    label: row.label,
    model: row.model || defaultModel(row.provider),
    apiKey,
    baseUrl: row.baseUrl || defaultBaseUrl(row.provider),
    params: row.params,
  };
  const completion = await completeWithProvider(runtime, "You are a connection test.", [
    { role: "user", content: "Reply with exactly: OK" },
  ]);
  return {
    ok: true,
    reply: completion.content.slice(0, 300),
    provider: completion.label,
    model: completion.model,
  };
}

export { defaultBaseUrl, defaultModel };
