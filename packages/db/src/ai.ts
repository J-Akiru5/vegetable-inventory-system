import { randomUUID } from "node:crypto";
import { bool, getDb, int, nowIso, text, trimmed } from "./core";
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

function scopeClause(orgId: string | null): { sql: string; params: string[] } {
  return orgId ? { sql: "org_id = ?", params: [orgId] } : { sql: "org_id IS NULL", params: [] };
}

export function listAiProviderConfigs(orgId: string | null): AiProviderConfig[] {
  const scope = scopeClause(orgId);
  const rows = getDb()
    .prepare(`SELECT * FROM ai_providers WHERE ${scope.sql} ORDER BY priority, created_at`)
    .all(...scope.params) as unknown as AiProviderRow[];
  return rows.map(mapConfig);
}

export function listAiRuntimeConfigs(orgId: string): AiProviderSecretRow[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM ai_providers
       WHERE enabled = 1 AND (org_id = ? OR org_id IS NULL)
       ORDER BY (org_id IS NULL), priority, created_at`,
    )
    .all(orgId) as unknown as AiProviderRow[];
  return rows.map(mapSecret);
}

export function getAiProviderConfig(
  id: string,
  orgId: string | null,
): AiProviderConfig | undefined {
  const scope = scopeClause(orgId);
  const row = getDb()
    .prepare(`SELECT * FROM ai_providers WHERE id = ? AND ${scope.sql}`)
    .get(id, ...scope.params) as AiProviderRow | undefined;
  return row ? mapConfig(row) : undefined;
}

export function getAiProviderSecretRow(
  id: string,
  orgId: string | null,
): AiProviderSecretRow | undefined {
  const scope = scopeClause(orgId);
  const row = getDb()
    .prepare(`SELECT * FROM ai_providers WHERE id = ? AND ${scope.sql}`)
    .get(id, ...scope.params) as AiProviderRow | undefined;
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

export function saveAiProviderConfig(
  orgId: string | null,
  input: AiProviderInput & { id?: string },
): AiProviderConfig {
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
  const scope = scopeClause(orgId);

  if (input.id) {
    const existing = getDb()
      .prepare(`SELECT * FROM ai_providers WHERE id = ? AND ${scope.sql}`)
      .get(input.id, ...scope.params) as AiProviderRow | undefined;
    if (!existing) throw new AppError("not_found", "AI provider not found", 404);
    const keyColumns =
      input.key === undefined
        ? ""
        : input.key === null
          ? ", api_key_ciphertext = NULL, api_key_iv = NULL, api_key_tag = NULL, api_key_version = NULL, api_key_last4 = NULL"
          : ", api_key_ciphertext = ?, api_key_iv = ?, api_key_tag = ?, api_key_version = ?, api_key_last4 = ?";
    const keyValues =
      input.key && input.key !== undefined
        ? [
            input.key.ciphertext,
            input.key.iv,
            input.key.tag,
            String(input.key.version),
            input.key.last4,
          ]
        : [];
    try {
      getDb()
        .prepare(
          `UPDATE ai_providers SET provider = ?, label = ?, base_url = ?, model = ?,
             api_key_env = ?, enabled = ?, priority = ?, params_json = ?, updated_at = ?
             ${keyColumns}
           WHERE id = ? AND ${scope.sql}`,
        )
        .run(
          provider,
          label,
          baseUrl,
          model,
          apiKeyEnv,
          enabled,
          priority,
          paramsJson,
          nowIso(),
          ...keyValues,
          input.id,
          ...scope.params,
        );
    } catch (error) {
      if (String(error).includes("ux_ai_provider_scope") || String(error).includes("UNIQUE")) {
        throw new AppError(
          "conflict",
          "A provider with that label already exists in this scope",
          409,
        );
      }
      throw error;
    }
    return getAiProviderConfig(input.id, orgId) as AiProviderConfig;
  }

  const id = randomUUID();
  const at = nowIso();
  const key = input.key ?? null;
  try {
    getDb()
      .prepare(
        `INSERT INTO ai_providers
         (id, org_id, provider, label, base_url, model, api_key_env,
          api_key_ciphertext, api_key_iv, api_key_tag, api_key_version, api_key_last4,
          enabled, priority, params_json, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        orgId,
        provider,
        label,
        baseUrl,
        model,
        apiKeyEnv,
        key?.ciphertext ?? null,
        key?.iv ?? null,
        key?.tag ?? null,
        key?.version ?? null,
        key?.last4 ?? null,
        enabled,
        priority,
        paramsJson,
        null,
        at,
        at,
      );
  } catch (error) {
    if (String(error).includes("ux_ai_provider_scope") || String(error).includes("UNIQUE")) {
      throw new AppError(
        "conflict",
        "A provider with that label already exists in this scope",
        409,
      );
    }
    throw error;
  }
  return getAiProviderConfig(id, orgId) as AiProviderConfig;
}

export function deleteAiProviderConfig(id: string, orgId: string | null): void {
  const scope = scopeClause(orgId);
  const result = getDb()
    .prepare(`DELETE FROM ai_providers WHERE id = ? AND ${scope.sql}`)
    .run(id, ...scope.params);
  if (Number(result.changes) === 0) {
    throw new AppError("not_found", "AI provider not found", 404);
  }
}
