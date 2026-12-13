import { randomUUID } from "node:crypto";
import { bool, int, nowIso, text, trimmed } from "./core";
import { isUniqueViolation, type ParameterList, paramList, query } from "./pg";
import { AppError } from "./types";

/**
 * AI provider configuration storage. Secrets arrive already encrypted from the
 * web layer; this module never hashes, logs or returns plaintext keys.
 */

export const AI_PROVIDER_KINDS = [
  "openai",
  "openai-compatible",
  "gemini",
  "anthropic",
  "opencode-go",
] as const;

export type AiProviderKind = (typeof AI_PROVIDER_KINDS)[number];

export interface AiProviderConfig {
  id: string;
  orgId: string | null;
  provider: AiProviderKind;
  label: string;
  baseUrl: string | null;
  model: string | null;
  apiKeyEnv: string | null;
  hasKey: boolean;
  keyLast4: string | null;
  enabled: boolean;
  priority: number;
  params: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AiProviderSecretRow extends AiProviderConfig {
  apiKeyCiphertext: string | null;
  apiKeyIv: string | null;
  apiKeyTag: string | null;
  apiKeyVersion: number | null;
}

export interface EncryptedKeyInput {
  ciphertext: string;
  iv: string;
  tag: string;
  version: number;
  last4: string;
}

export interface AiProviderInput {
  provider: AiProviderKind;
  label?: string;
  baseUrl?: string | null;
  model?: string | null;
  apiKeyEnv?: string | null;
  enabled?: boolean;
  priority?: number;
  params?: Record<string, unknown>;
  /** Omit to keep the stored key, null to clear it, an object to replace it. */
  key?: EncryptedKeyInput | null;
}

interface AiProviderRow {
  id: string;
  org_id: string | null;
  provider: AiProviderKind;
  label: string;
  base_url: string | null;
  model: string | null;
  api_key_env: string | null;
  api_key_ciphertext: string | null;
  api_key_iv: string | null;
  api_key_tag: string | null;
  api_key_version: number | null;
  api_key_last4: string | null;
  enabled: number;
  priority: number;
  params_json: string | null;
  created_at: string;
  updated_at: string;
}

function safeParams(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function mapConfig(row: AiProviderRow): AiProviderConfig {
  return {
    id: row.id,
    orgId: text(row.org_id),
    provider: row.provider,
    label: row.label,
    baseUrl: text(row.base_url),
    model: text(row.model),
    apiKeyEnv: text(row.api_key_env),
    hasKey: Boolean(row.api_key_ciphertext),
    keyLast4: text(row.api_key_last4),
    enabled: bool(row.enabled),
    priority: int(row.priority),
    params: safeParams(row.params_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSecret(row: AiProviderRow): AiProviderSecretRow {
  return {
    ...mapConfig(row),
    apiKeyCiphertext: text(row.api_key_ciphertext),
    apiKeyIv: text(row.api_key_iv),
    apiKeyTag: text(row.api_key_tag),
    apiKeyVersion: row.api_key_version === null ? null : int(row.api_key_version),
  };
}

function scopeClause(params: ParameterList, orgId: string | null): string {
  return orgId ? `org_id = ${params.add(orgId)}` : "org_id IS NULL";
}

export async function listAiProviderConfigs(orgId: string | null): Promise<AiProviderConfig[]> {
  const params = paramList();
  const scope = scopeClause(params, orgId);
  const rows = await query<AiProviderRow>(
    `SELECT * FROM ai_providers WHERE ${scope} ORDER BY priority, created_at`,
    params.values,
  );
  return rows.map(mapConfig);
}

export async function listAiRuntimeConfigs(orgId: string): Promise<AiProviderSecretRow[]> {
  const rows = await query<AiProviderRow>(
    `SELECT * FROM ai_providers
     WHERE enabled = 1 AND (org_id = $1 OR org_id IS NULL)
     ORDER BY (org_id IS NULL), priority, created_at`,
    [orgId],
  );
  return rows.map(mapSecret);
}

export async function getAiProviderConfig(
  id: string,
  orgId: string | null,
): Promise<AiProviderConfig | undefined> {
  const params = paramList();
  const scope = scopeClause(params, orgId);
  const idPlaceholder = params.add(id);
  const rows = await query<AiProviderRow>(
    `SELECT * FROM ai_providers WHERE id = ${idPlaceholder} AND ${scope}`,
    params.values,
  );
  const row = rows[0];
  return row ? mapConfig(row) : undefined;
}

export async function getAiProviderSecretRow(
  id: string,
  orgId: string | null,
): Promise<AiProviderSecretRow | undefined> {
  const params = paramList();
  const scope = scopeClause(params, orgId);
  const idPlaceholder = params.add(id);
  const rows = await query<AiProviderRow>(
    `SELECT * FROM ai_providers WHERE id = ${idPlaceholder} AND ${scope}`,
    params.values,
  );
  const row = rows[0];
  return row ? mapSecret(row) : undefined;
}

function validateProvider(value: string): AiProviderKind {
  if (!AI_PROVIDER_KINDS.includes(value as AiProviderKind)) {
    throw new AppError("invalid_input", "Unknown AI provider");
  }
  return value as AiProviderKind;
}

function validateBaseUrl(
  value: string | null | undefined,
  provider: AiProviderKind,
): string | null {
  const url = trimmed(value);
  if (!url) {
    if (provider === "openai-compatible") {
      throw new AppError(
        "invalid_input",
        "A base URL is required for an OpenAI-compatible provider",
      );
    }
    return null;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("scheme");
    }
    return parsed.toString().replace(/\/$/, "");
  } catch {
    throw new AppError("invalid_input", "Base URL must be a valid http(s) URL");
  }
}

function providerConflict(error: unknown): never {
  if (isUniqueViolation(error, "ux_ai_provider_scope") || isUniqueViolation(error)) {
    throw new AppError("conflict", "A provider with that label already exists in this scope", 409);
  }
  throw error;
}

export async function saveAiProviderConfig(
  orgId: string | null,
  input: AiProviderInput & { id?: string },
): Promise<AiProviderConfig> {
  const provider = validateProvider(input.provider);
  const label = (input.label ?? provider).trim();
  if (!label) throw new AppError("invalid_input", "A label is required");
  if (label.length > 60)
    throw new AppError("invalid_input", "Label must be 60 characters or fewer");
  const baseUrl = validateBaseUrl(input.baseUrl, provider);
  const model = trimmed(input.model) || null;
  const apiKeyEnv = trimmed(input.apiKeyEnv) || null;
  const enabled = input.enabled === false ? 0 : 1;
  const priority =
    input.priority === undefined ? 100 : Math.min(9999, Math.max(0, Math.round(input.priority)));
  const paramsJson =
    input.params && Object.keys(input.params).length > 0 ? JSON.stringify(input.params) : null;

  if (input.id) {
    const existing = await getAiProviderConfig(input.id, orgId);
    if (!existing) throw new AppError("not_found", "AI provider not found", 404);

    const params = paramList();
    const fields = [
      `provider = ${params.add(provider)}`,
      `label = ${params.add(label)}`,
      `base_url = ${params.add(baseUrl)}`,
      `model = ${params.add(model)}`,
      `api_key_env = ${params.add(apiKeyEnv)}`,
      `enabled = ${params.add(enabled)}`,
      `priority = ${params.add(priority)}`,
      `params_json = ${params.add(paramsJson)}`,
      `updated_at = ${params.add(nowIso())}`,
    ];
    if (input.key === null) {
      fields.push(
        "api_key_ciphertext = NULL",
        "api_key_iv = NULL",
        "api_key_tag = NULL",
        "api_key_version = NULL",
        "api_key_last4 = NULL",
      );
    } else if (input.key) {
      fields.push(
        `api_key_ciphertext = ${params.add(input.key.ciphertext)}`,
        `api_key_iv = ${params.add(input.key.iv)}`,
        `api_key_tag = ${params.add(input.key.tag)}`,
        `api_key_version = ${params.add(input.key.version)}`,
        `api_key_last4 = ${params.add(input.key.last4)}`,
      );
    }
    const scope = scopeClause(params, orgId);
    const idPlaceholder = params.add(input.id);
    try {
      await query(
        `UPDATE ai_providers SET ${fields.join(", ")} WHERE id = ${idPlaceholder} AND ${scope}`,
        params.values,
      );
    } catch (error) {
      providerConflict(error);
    }
    return (await getAiProviderConfig(input.id, orgId)) as AiProviderConfig;
  }

  const id = randomUUID();
  const at = nowIso();
  const key = input.key ?? null;
  const params = paramList();
  const values = [
    params.add(id),
    params.add(orgId),
    params.add(provider),
    params.add(label),
    params.add(baseUrl),
    params.add(model),
    params.add(apiKeyEnv),
    params.add(key?.ciphertext ?? null),
    params.add(key?.iv ?? null),
    params.add(key?.tag ?? null),
    params.add(key?.version ?? null),
    params.add(key?.last4 ?? null),
    params.add(enabled),
    params.add(priority),
    params.add(paramsJson),
    params.add(null),
    params.add(at),
    params.add(at),
  ];
  try {
    await query(
      `INSERT INTO ai_providers
       (id, org_id, provider, label, base_url, model, api_key_env,
        api_key_ciphertext, api_key_iv, api_key_tag, api_key_version, api_key_last4,
        enabled, priority, params_json, created_by, created_at, updated_at)
       VALUES (${values.join(", ")})`,
      params.values,
    );
  } catch (error) {
    providerConflict(error);
  }
  return (await getAiProviderConfig(id, orgId)) as AiProviderConfig;
}

export async function deleteAiProviderConfig(id: string, orgId: string | null): Promise<void> {
  const params = paramList();
  const scope = scopeClause(params, orgId);
  const idPlaceholder = params.add(id);
  const rows = await query(
    `DELETE FROM ai_providers WHERE id = ${idPlaceholder} AND ${scope} RETURNING id`,
    params.values,
  );
  if (rows.length === 0) {
    throw new AppError("not_found", "AI provider not found", 404);
  }
}
