const SESSION_COOKIE = "vis_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const encoder = new TextEncoder();

export interface SessionPayload {
  /** User id. */
  sub: string;
  /** Active organization id, or an empty string for a platform-only session. */
  org: string;
  /** Signature hint only; authority is always re-read from the database. */
  platform?: boolean;
  /** User session generation, incremented when the PIN changes. */
  ver: number;
  /** Expiry, milliseconds since epoch. */
  exp: number;
}

function secret(): string {
  const value = process.env.APP_SECRET?.trim();
  if (!value || value === "dev-only-change-this-secret" || value.length < 32) {
    throw new Error(
      "APP_SECRET must be a private value of at least 32 characters. Run `pnpm setup` and restart the app.",
    );
  }
  return value;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function key(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createSessionToken(input: {
  userId: string;
  orgId: string;
  sessionVersion: number;
  platformAdmin?: boolean;
}): Promise<string> {
  const payload: SessionPayload = {
    sub: input.userId,
    org: input.orgId,
    platform: input.platformAdmin ?? false,
    ver: input.sessionVersion,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const data = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign("HMAC", await key(), encoder.encode(data));
  return `${data}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
): Promise<SessionPayload | null> {
  if (!token) return null;
  const [data, signature] = token.split(".");
  if (!data || !signature) return null;
  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await key(),
      fromBase64Url(signature).buffer as ArrayBuffer,
      encoder.encode(data),
    );
    if (!valid) return null;
    const payload = JSON.parse(
      new TextDecoder().decode(fromBase64Url(data)),
    ) as Partial<SessionPayload>;
    if (
      typeof payload.sub !== "string" ||
      typeof payload.org !== "string" ||
      typeof payload.ver !== "number" ||
      typeof payload.exp !== "number" ||
      payload.exp <= Date.now()
    ) {
      return null;
    }
    return {
      sub: payload.sub,
      org: payload.org,
      platform: payload.platform === true,
      ver: payload.ver,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export const SESSION_MAX_AGE_SECONDS = SESSION_TTL_MS / 1000;

export { SESSION_COOKIE, SESSION_TTL_MS };
