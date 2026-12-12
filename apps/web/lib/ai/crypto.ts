import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * AES-256-GCM for provider keys at rest. The master key comes from
 * AI_SECRET_KEY when present; in this local-first app APP_SECRET is the
 * fallback so a key can be configured without extra deployment steps.
 */

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const KEY_VERSION = 1;

function masterKey(): Buffer {
  const dedicated = process.env.AI_SECRET_KEY?.trim();
  if (dedicated) {
    return /^[0-9a-fA-F]{64}$/.test(dedicated)
      ? Buffer.from(dedicated, "hex")
      : createHash("sha256").update(dedicated).digest();
  }
  const fallback = process.env.APP_SECRET?.trim();
  if (!fallback || fallback === "dev-only-change-this-secret") {
    throw new Error(
      "Set AI_SECRET_KEY or a private APP_SECRET before storing an AI key. Run `pnpm setup`.",
    );
  }
  // Domain separation: the session HMAC key and the AI encryption key must not
  // be the same bytes even when they come from the same local secret.
  return createHash("sha256").update(`vis:ai-fallback:${fallback}`).digest();
}

function additionalData(provider: string, scope: string): Buffer {
  return Buffer.from(`vis:ai-provider:${scope}:${provider}`, "utf8");
}

export interface EncryptedApiKey {
  ciphertext: string;
  iv: string;
  tag: string;
  version: number;
  last4: string;
}

export function encryptApiKey(
  provider: string,
  apiKey: string,
  scope = "platform",
): EncryptedApiKey {
  const key = masterKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(additionalData(provider, scope));
  const ciphertext = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("hex"),
    iv: iv.toString("hex"),
    tag: cipher.getAuthTag().toString("hex"),
    version: KEY_VERSION,
    last4: apiKey.length >= 8 ? apiKey.slice(-4) : "",
  };
}

export function decryptApiKey(input: {
  provider: string;
  ciphertext: string | null;
  iv: string | null;
  tag: string | null;
  version: number | null;
  scope?: string;
}): string | null {
  if (!input.ciphertext || !input.iv || !input.tag) return null;
  try {
    const decipher = createDecipheriv(ALGORITHM, masterKey(), Buffer.from(input.iv, "hex"));
    decipher.setAAD(additionalData(input.provider, input.scope ?? "platform"));
    decipher.setAuthTag(Buffer.from(input.tag, "hex"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(input.ciphertext, "hex")),
      decipher.final(),
    ]);
    return plaintext.toString("utf8");
  } catch {
    return null;
  }
}

export function secretStorageKind(): "dedicated" | "app-secret" {
  return process.env.AI_SECRET_KEY?.trim() ? "dedicated" : "app-secret";
}
