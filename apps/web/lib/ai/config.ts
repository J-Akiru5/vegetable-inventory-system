import {
  type AiProviderConfig,
  type AiProviderKind,
  AppError,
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

// Provider keys must be stored encrypted through the console. Environment
// variables are deliberately not read here: a tenant administrator can set a
// provider base URL, so reading arbitrary env names would let them exfiltrate
// the session/AI master secrets.

export interface ProviderLists {
  organization: AiProviderConfig[];
  platform: AiProviderConfig[];
  secretStorage: ReturnType<typeof secretStorageKind>;
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1" || host.endsWith(".local")) return true;
  const octets = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!octets) return false;
  const [first, second] = [Number(octets[1]), Number(octets[2])];
  if (first === 10 || first === 127) return true;
  if (first === 192 && second === 168) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  return false;
}

/**
 * Public providers must use HTTPS. Plain HTTP is only accepted for a local or
 * private-network gateway; cloud metadata/link-local addresses are rejected.
 * This limits SSRF from a tenant-supplied provider URL.
 */
function assertSafeBaseUrl(baseUrl: string | null | undefined): void {
  const value = baseUrl?.trim();
  if (!value) return;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AppError("invalid_input", "Base URL must be a valid URL");
  }
  if (url.username || url.password) {
    throw new AppError("invalid_input", "Base URL must not contain credentials");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new AppError("invalid_input", "Base URL must use HTTPS");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "169.254.169.254" ||
    host.startsWith("169.254.") ||
    host === "metadata.google.internal"
  ) {
    throw new AppError("invalid_input", "That host is not allowed for a provider");
  }
  if (url.protocol === "http:" && !isPrivateHost(host)) {
    throw new AppError("invalid_input", "Public AI providers must use HTTPS");
  }
}

export async function listProvidersForScope(orgId: string): Promise<ProviderLists> {
  return {
    organization: await listAiProviderConfigs(orgId),
    // A tenant AI manager may know that a platform fallback exists, but not
    // its model, base URL or key hint.
    platform: (await listAiProviderConfigs(null)).map((provider) => ({
      ...provider,
      baseUrl: null,
      model: null,
      apiKeyEnv: null,
      keyLast4: null,
    })),
    secretStorage: secretStorageKind(),
  };
}

/**
 * Organization rows first, then platform rows. A row without a usable key is
 * skipped rather than failing the whole chain; the caller can then fall back to
 * local, data-grounded answers.
 */
export async function resolveRuntimeChain(orgId: string): Promise<AiRuntimeConfig[]> {
  const rows = await listAiRuntimeConfigs(orgId);
  const chain: AiRuntimeConfig[] = [];
  for (const row of rows) {
    const apiKey = row.apiKeyCiphertext
      ? decryptApiKey({
          provider: row.provider,
          ciphertext: row.apiKeyCiphertext,
          iv: row.apiKeyIv,
          tag: row.apiKeyTag,
          version: row.apiKeyVersion,
          scope: row.orgId ?? "platform",
        })
      : null;
    if (!apiKey) continue;
    const baseUrl = row.baseUrl || defaultBaseUrl(row.provider);
    if (!baseUrl) continue;
    try {
      assertSafeBaseUrl(baseUrl);
    } catch {
      console.warn(`[ai] refusing unsafe base URL for provider ${row.label}`);
      continue;
    }
    chain.push({
      id: row.id,
      source: row.orgId ? "organization" : "platform",
      provider: row.provider,
      label: row.label,
      model: row.model || defaultModel(row.provider),
      apiKey,
      baseUrl,
      params: row.params,
    });
  }
  return chain;
}

export async function saveProvider(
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
): Promise<AiProviderConfig> {
  assertSafeBaseUrl(input.baseUrl);
  return saveProviderUnchecked(orgId, input);
}

async function saveProviderUnchecked(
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
): Promise<AiProviderConfig> {
  const existing = input.id ? await getAiProviderConfig(input.id, orgId) : undefined;
  if (input.id && !existing) {
    throw new AppError("not_found", "AI provider not found", 404);
  }
  const key = input.apiKey?.trim()
    ? encryptApiKey(input.provider, input.apiKey.trim(), orgId ?? "platform")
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

export async function removeProvider(id: string, orgId: string | null): Promise<void> {
  await deleteAiProviderConfig(id, orgId);
}

export async function providerById(
  id: string,
  orgId: string | null,
): Promise<AiProviderConfig | undefined> {
  return getAiProviderConfig(id, orgId);
}

export async function testProvider(
  id: string,
  orgId: string | null,
): Promise<{ ok: boolean; reply: string; provider: string; model: string }> {
  const row = await getAiProviderSecretRow(id, orgId);
  if (!row) throw new Error("AI provider not found");
  const apiKey = row.apiKeyCiphertext
    ? decryptApiKey({
        provider: row.provider,
        ciphertext: row.apiKeyCiphertext,
        iv: row.apiKeyIv,
        tag: row.apiKeyTag,
        version: row.apiKeyVersion,
        scope: row.orgId ?? "platform",
      })
    : null;
  if (!apiKey) throw new AppError("invalid_input", "This provider has no stored API key");
  const baseUrl = row.baseUrl || defaultBaseUrl(row.provider);
  if (!baseUrl) throw new AppError("invalid_input", "This provider has no base URL");
  assertSafeBaseUrl(baseUrl);
  const runtime: AiRuntimeConfig = {
    id: row.id,
    source: row.orgId ? "organization" : "platform",
    provider: row.provider,
    label: row.label,
    model: row.model || defaultModel(row.provider),
    apiKey,
    baseUrl,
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
