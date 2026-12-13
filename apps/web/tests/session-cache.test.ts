import { describe, expect, it } from "vitest";
import { ApiError } from "../lib/client/api";
import {
  clearSessionSnapshot,
  createSessionSnapshot,
  decodeSessionSnapshot,
  isSnapshotUsable,
  readSessionSnapshot,
  resolveSessionStartup,
  SESSION_SNAPSHOT_KEY,
  SESSION_SNAPSHOT_MAX_AGE_MS,
  SESSION_SNAPSHOT_VERSION,
  type SessionSnapshotStorage,
  saveSessionSnapshot,
  writeSessionSnapshot,
} from "../lib/client/session-cache";
import type { SessionData, SessionResponse } from "../lib/client/types";

class MemoryStorage implements SessionSnapshotStorage {
  readonly items = new Map<string, string>();

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }
}

class FlakyStorage extends MemoryStorage {
  refuseWrites = false;

  override setItem(key: string, value: string): void {
    if (this.refuseWrites) throw new Error("quota exceeded");
    super.setItem(key, value);
  }
}

function makeSession(orgId = "org-jaro", userId = "user-1"): SessionData {
  return {
    authenticated: true,
    user: { id: userId, name: "Ana Reyes", username: "ana", email: "ana@example.com" },
    org: {
      id: orgId,
      name: "Jaro Market",
      slug: orgId,
      status: "active",
      plan: "stall",
      role: "owner",
    },
    memberships: [
      {
        orgId,
        orgName: "Jaro Market",
        orgSlug: orgId,
        orgStatus: "active",
        role: "owner",
      },
    ],
    permissions: ["view_dashboard", "record_movements"],
    platformAdmin: false,
  };
}

function signedOut() {
  return { authenticated: false as const };
}

describe("startup session decision", () => {
  it("uses the server session and refreshes the snapshot", () => {
    const session = makeSession();
    const state = resolveSessionStartup({ ok: true, response: session }, null);

    expect(state).toEqual({
      session,
      offline: false,
      stale: false,
      staleSince: null,
      persist: session,
      clear: false,
    });
  });

  it("signs out and drops the snapshot when the server says signed out", () => {
    const state = resolveSessionStartup({ ok: true, response: signedOut() }, null);

    expect(state.session).toBeNull();
    expect(state.offline).toBe(false);
    expect(state.clear).toBe(true);
    expect(state.persist).toBeNull();
  });

  it("restores the snapshot on a transport failure and marks it stale", () => {
    const session = makeSession();
    const savedAt = Date.now() - 60_000;
    const snapshot = createSessionSnapshot(session, savedAt);

    const state = resolveSessionStartup(
      { ok: false, error: new ApiError(0, "network_error", "No connection.") },
      snapshot,
      savedAt + 60_000,
    );

    expect(state.session).toEqual(session);
    expect(state.offline).toBe(true);
    expect(state.stale).toBe(true);
    expect(state.staleSince).toBe(snapshot.savedAt);
    // Restoring must not refresh savedAt, or the snapshot would never expire.
    expect(state.persist).toBeNull();
    expect(state.clear).toBe(false);
  });

  it("restores the snapshot for the service worker's 503 offline envelope", () => {
    const session = makeSession();
    const snapshot = createSessionSnapshot(session);
    const state = resolveSessionStartup(
      { ok: false, error: new ApiError(503, "offline", "No network.") },
      snapshot,
    );

    expect(state.session).toEqual(session);
    expect(state.stale).toBe(true);
    expect(state.offline).toBe(true);
  });

  it("restores the snapshot for a 5xx server failure", () => {
    const session = makeSession();
    const state = resolveSessionStartup(
      { ok: false, error: new ApiError(500, "server_error", "The server failed.") },
      createSessionSnapshot(session),
    );

    expect(state.session).toEqual(session);
    expect(state.offline).toBe(true);
  });

  it("never treats a 401 as offline-authenticated, even with a snapshot", () => {
    const state = resolveSessionStartup(
      { ok: false, error: new ApiError(401, "unauthorized", "Session expired.") },
      createSessionSnapshot(makeSession()),
    );

    expect(state.session).toBeNull();
    expect(state.offline).toBe(false);
    expect(state.stale).toBe(false);
    expect(state.staleSince).toBeNull();
    expect(state.clear).toBe(true);
    expect(state.persist).toBeNull();
  });

  it("presents the sign-in state offline when no snapshot was ever saved", () => {
    const state = resolveSessionStartup(
      { ok: false, error: new ApiError(0, "network_error", "No connection.") },
      null,
    );

    expect(state.session).toBeNull();
    expect(state.offline).toBe(true);
    expect(state.stale).toBe(false);
    expect(state.clear).toBe(false);
  });

  it("treats a malformed 200 as untrustworthy instead of authenticated", () => {
    const session = makeSession();
    const state = resolveSessionStartup(
      { ok: true, response: null as unknown as SessionResponse },
      createSessionSnapshot(session),
    );

    expect(state.session).toEqual(session);
    expect(state.stale).toBe(true);
    expect(state.persist).toBeNull();
  });

  it("does not restore a snapshot past its maximum age", () => {
    const now = Date.now();
    const snapshot = createSessionSnapshot(makeSession(), now - SESSION_SNAPSHOT_MAX_AGE_MS - 1);
    const state = resolveSessionStartup(
      { ok: false, error: new ApiError(0, "network_error", "No connection.") },
      snapshot,
      now,
    );

    expect(state.session).toBeNull();
    expect(state.stale).toBe(false);
    expect(state.clear).toBe(true);
  });

  it("does not trust a snapshot saved far in the future", () => {
    const now = Date.now();
    const snapshot = createSessionSnapshot(makeSession(), now + 2 * 24 * 60 * 60 * 1000);

    expect(isSnapshotUsable(snapshot, now)).toBe(false);
    const state = resolveSessionStartup(
      { ok: false, error: new ApiError(0, "network_error", "No connection.") },
      snapshot,
      now,
    );
    expect(state.session).toBeNull();
  });
});

describe("session snapshot storage", () => {
  it("round-trips a versioned snapshot with its saved timestamp", () => {
    const storage = new MemoryStorage();
    const session = makeSession();
    const savedAt = Date.UTC(2026, 11, 13, 8, 0, 0);

    expect(writeSessionSnapshot(storage, session, savedAt)).toBe(true);
    const envelope = JSON.parse(storage.getItem(SESSION_SNAPSHOT_KEY) as string);
    expect(envelope.version).toBe(SESSION_SNAPSHOT_VERSION);
    expect(envelope.savedAt).toBe(new Date(savedAt).toISOString());

    const snapshot = readSessionSnapshot(storage, savedAt + 5_000);
    expect(snapshot?.session).toEqual(session);
    expect(snapshot?.savedAt).toBe(new Date(savedAt).toISOString());
  });

  it("rejects a different schema version instead of guessing", () => {
    const encoded = JSON.stringify({
      ...createSessionSnapshot(makeSession()),
      version: SESSION_SNAPSHOT_VERSION + 1,
    });

    expect(decodeSessionSnapshot(encoded)).toBeNull();
  });

  it("rejects corrupt or structurally incomplete payloads", () => {
    expect(decodeSessionSnapshot("{not json")).toBeNull();
    expect(decodeSessionSnapshot(JSON.stringify({ version: SESSION_SNAPSHOT_VERSION }))).toBeNull();

    const noUser = {
      ...createSessionSnapshot(makeSession()),
      session: { ...makeSession(), user: null },
    };
    expect(decodeSessionSnapshot(JSON.stringify(noUser))).toBeNull();

    const unauthenticated = {
      ...createSessionSnapshot(makeSession()),
      session: { authenticated: false },
    };
    expect(decodeSessionSnapshot(JSON.stringify(unauthenticated))).toBeNull();
  });

  it("self-heals a corrupt stored value on read", () => {
    const storage = new MemoryStorage();
    storage.setItem(SESSION_SNAPSHOT_KEY, "{not json");

    expect(readSessionSnapshot(storage)).toBeNull();
    expect(storage.getItem(SESSION_SNAPSHOT_KEY)).toBeNull();
  });

  it("drops an expired snapshot on read", () => {
    const storage = new MemoryStorage();
    const now = Date.now();
    writeSessionSnapshot(storage, makeSession(), now - SESSION_SNAPSHOT_MAX_AGE_MS - 1);

    expect(readSessionSnapshot(storage, now)).toBeNull();
    expect(storage.getItem(SESSION_SNAPSHOT_KEY)).toBeNull();
  });

  it("keeps one slot, so an org switch replaces the previous tenant", () => {
    const storage = new MemoryStorage();
    writeSessionSnapshot(storage, makeSession("org-jaro"));
    writeSessionSnapshot(storage, makeSession("org-tagum"));

    expect(readSessionSnapshot(storage)?.session.org?.id).toBe("org-tagum");
  });

  it("clears the previous user's snapshot on logout", () => {
    const storage = new MemoryStorage();
    writeSessionSnapshot(storage, makeSession("org-jaro", "user-a"));

    clearSessionSnapshot(storage);

    expect(readSessionSnapshot(storage)).toBeNull();
  });

  it("drops the old snapshot when the replacement write is refused", () => {
    const storage = new FlakyStorage();
    writeSessionSnapshot(storage, makeSession("org-jaro", "user-a"));
    storage.refuseWrites = true;

    expect(saveSessionSnapshot(makeSession("org-tagum", "user-b"), storage)).toBe(false);
    expect(storage.getItem(SESSION_SNAPSHOT_KEY)).toBeNull();
  });
});
