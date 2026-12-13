// Last known-good session snapshot, persisted only so an offline PWA reload can
// still render the cached tenant it belongs to.
//
// The snapshot is UX state, never authorization. It does not grant permissions
// and it is never read to authorize a request: every request is still
// authenticated and authorized by the server. A 401 is authoritative and always
// wins over a snapshot; only transport/unavailable failures fall back to it.
//
// This module stays pure and storage-injectable so the decision table can be
// unit-tested in Node without a browser.

import type { SessionData, SessionResponse } from "./types";

export const SESSION_SNAPSHOT_KEY = "vis.session.snapshot";
export const SESSION_SNAPSHOT_VERSION = 1;
// A device that has been offline for longer than this falls back to the sign-in
// screen instead of presenting month-old tenant data as the current session.
export const SESSION_SNAPSHOT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
// Tolerate a small clock difference, but not a snapshot "saved" in the future.
export const SESSION_SNAPSHOT_MAX_FUTURE_SKEW_MS = 24 * 60 * 60 * 1000;

export interface SessionSnapshot {
  version: number;
  savedAt: string;
  session: SessionData;
}

export interface SessionSnapshotStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Minimal shape check for untrusted localStorage data. It intentionally does
 * not re-derive permissions: the payload was authored by the server, and a
 * damaged snapshot must be discarded rather than repaired.
 */
export function isSessionData(value: unknown): value is SessionData {
  if (!isRecord(value) || value.authenticated !== true) return false;
  if (!isRecord(value.user) || typeof value.user.id !== "string" || !value.user.id) return false;
  if (typeof value.platformAdmin !== "boolean") return false;
  if (!Array.isArray(value.permissions)) return false;
  if (!value.permissions.every((permission) => typeof permission === "string")) return false;
  if (!Array.isArray(value.memberships)) return false;
  const membershipsOk = value.memberships.every(
    (membership) =>
      isRecord(membership) &&
      typeof membership.orgId === "string" &&
      membership.orgId.length > 0 &&
      typeof membership.role === "string",
  );
  if (!membershipsOk) return false;
  if (value.org === null) return true;
  return isRecord(value.org) && typeof value.org.id === "string" && value.org.id.length > 0;
}

export function createSessionSnapshot(session: SessionData, now = Date.now()): SessionSnapshot {
  return {
    version: SESSION_SNAPSHOT_VERSION,
    savedAt: new Date(now).toISOString(),
    session,
  };
}

export function decodeSessionSnapshot(raw: string): SessionSnapshot | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (parsed.version !== SESSION_SNAPSHOT_VERSION) return null;
  const savedAt = parsed.savedAt;
  if (typeof savedAt !== "string" || !Number.isFinite(Date.parse(savedAt))) return null;
  const session = parsed.session;
  if (!isSessionData(session)) return null;
  return { version: SESSION_SNAPSHOT_VERSION, savedAt, session };
}

export function isSnapshotUsable(snapshot: SessionSnapshot, now = Date.now()): boolean {
  const savedAt = Date.parse(snapshot.savedAt);
  if (!Number.isFinite(savedAt)) return false;
  const age = now - savedAt;
  return age <= SESSION_SNAPSHOT_MAX_AGE_MS && age >= -SESSION_SNAPSHOT_MAX_FUTURE_SKEW_MS;
}

/** localStorage in the browser; null during SSR or when storage is blocked. */
export function sessionSnapshotStorage(): SessionSnapshotStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readSessionSnapshot(
  storage: SessionSnapshotStorage | null,
  now = Date.now(),
): SessionSnapshot | null {
  if (!storage) return null;
  let raw: string | null;
  try {
    raw = storage.getItem(SESSION_SNAPSHOT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  const snapshot = decodeSessionSnapshot(raw);
  if (!snapshot || !isSnapshotUsable(snapshot, now)) {
    clearSessionSnapshot(storage);
    return null;
  }
  return snapshot;
}

/** Returns false when storage is unavailable, so callers can drop a stale key. */
export function writeSessionSnapshot(
  storage: SessionSnapshotStorage | null,
  session: SessionData,
  now = Date.now(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SESSION_SNAPSHOT_KEY, JSON.stringify(createSessionSnapshot(session, now)));
    return true;
  } catch {
    // Private mode or a full quota: offline UX degrades, auth does not.
    return false;
  }
}

export function clearSessionSnapshot(storage: SessionSnapshotStorage | null): void {
  if (!storage) return;
  try {
    storage.removeItem(SESSION_SNAPSHOT_KEY);
  } catch {
    // Nothing to do; the next read will fail closed.
  }
}

/**
 * Replace the browser snapshot with an authoritative session. If the write is
 * refused, the old slot is deleted: a failed write must never leave the previous
 * user or organization cached behind the new sign-in.
 */
export function saveSessionSnapshot(
  session: SessionData,
  storage: SessionSnapshotStorage | null = sessionSnapshotStorage(),
  now = Date.now(),
): boolean {
  if (writeSessionSnapshot(storage, session, now)) return true;
  clearSessionSnapshot(storage);
  return false;
}

export function clearStoredSessionSnapshot(
  storage: SessionSnapshotStorage | null = sessionSnapshotStorage(),
): void {
  clearSessionSnapshot(storage);
}

export type SessionFailureKind = "unauthorized" | "unavailable";

/**
 * Only an explicit 401 signs the user out. A transport throw (status 0), a 5xx,
 * or the service worker's 503/offline envelope is "unavailable", which may use
 * the snapshot. Other 4xx responses are also treated as unavailable rather than
 * proving that the Supabase session is gone; the server still rejects requests.
 */
export function classifySessionFailure(error: unknown): SessionFailureKind {
  if (isRecord(error) && error.status === 401) return "unauthorized";
  return "unavailable";
}

export type SessionProbe = { ok: true; response: SessionResponse } | { ok: false; error: unknown };

export interface SessionStartupState {
  session: SessionData | null;
  /** The last session probe could not produce a trustworthy server answer. */
  offline: boolean;
  /** The authenticated session came from the stored snapshot, not the server. */
  stale: boolean;
  /** ISO time of the restored snapshot, for an "as of" notice. */
  staleSince: string | null;
  /** Authoritative session to persist; null when nothing should be written. */
  persist: SessionData | null;
  /** The stored snapshot must be discarded (signed out or explicitly expired). */
  clear: boolean;
}

/**
 * Startup decision table:
 *  - server says authenticated -> use it and refresh the snapshot
 *  - server says signed out      -> sign-in state, drop the snapshot
 *  - 401                         -> sign-in state, drop the snapshot (never offline-auth)
 *  - any other failure           -> restore a usable snapshot and mark it stale
 *
 * A malformed 200 is treated like any other untrustworthy answer, not as an
 * authenticated session.
 */
export function resolveSessionStartup(
  probe: SessionProbe,
  snapshot: SessionSnapshot | null,
  now = Date.now(),
): SessionStartupState {
  const signedOut: SessionStartupState = {
    session: null,
    offline: false,
    stale: false,
    staleSince: null,
    persist: null,
    clear: true,
  };

  if (probe.ok) {
    const response: unknown = probe.response;
    if (isRecord(response) && response.authenticated === false) return signedOut;
    if (isSessionData(response)) {
      return {
        session: response,
        offline: false,
        stale: false,
        staleSince: null,
        persist: response,
        clear: false,
      };
    }
  } else if (classifySessionFailure(probe.error) === "unauthorized") {
    return signedOut;
  }

  const usable = snapshot && isSnapshotUsable(snapshot, now) ? snapshot : null;
  return {
    session: usable?.session ?? null,
    offline: true,
    stale: Boolean(usable),
    staleSince: usable?.savedAt ?? null,
    persist: null,
    // An expired snapshot is dead weight; drop it the next time we notice.
    clear: Boolean(snapshot) && !usable,
  };
}
