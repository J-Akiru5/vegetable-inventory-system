import { describe, expect, it } from "vitest";
import {
  classifyTransportFailure,
  OUTBOX_BATCH_LIMIT,
  planSyncResults,
  type QueueRowLike,
  type SyncResultLike,
  selectFlushBatch,
} from "../lib/offline/queue";
import { cacheScopeFor, isKeyInScope, scopedCacheKey } from "../lib/offline/tenant";

function row(
  id: number,
  idempotencyKey: string,
  status: QueueRowLike["status"] = "queued",
): QueueRowLike {
  return { id, idempotencyKey, status, attempts: 0 };
}

function result(
  idempotencyKey: string,
  status: SyncResultLike["status"],
  message?: string,
): SyncResultLike {
  return { idempotencyKey, status, ...(message ? { message } : {}) };
}

describe("tenant-scoped cache keys", () => {
  it("never collapses two organizations onto the same key", () => {
    const jaro = cacheScopeFor({ orgId: "org-jaro", userId: "user-1" });
    const tagum = cacheScopeFor({ orgId: "org-tagum", userId: "user-1" });
    expect(scopedCacheKey(jaro, "dashboard")).toBe("org-jaro:dashboard");
    expect(scopedCacheKey(tagum, "dashboard")).toBe("org-tagum:dashboard");
    expect(scopedCacheKey(jaro, "dashboard")).not.toBe(scopedCacheKey(tagum, "dashboard"));
  });

  it("gives a platform admin without an active org a per-user scope", () => {
    const first = cacheScopeFor({ orgId: null, userId: "user-1" });
    const second = cacheScopeFor({ orgId: null, userId: "user-2" });
    expect(scopedCacheKey(first, "platform-overview")).toBe("user:user-1:platform-overview");
    expect(scopedCacheKey(first, "platform-overview")).not.toBe(
      scopedCacheKey(second, "platform-overview"),
    );
  });

  it("returns no scope when signed out", () => {
    expect(cacheScopeFor(null)).toBeNull();
    expect(scopedCacheKey(null, "dashboard")).toBeNull();
    expect(cacheScopeFor({ orgId: "  ", userId: "  " })).toBeNull();
  });

  it("matches scope prefixes on a boundary, not a partial org id", () => {
    expect(isKeyInScope("org-jaro:dashboard", "org-jaro")).toBe(true);
    expect(isKeyInScope("org-jaro-2:dashboard", "org-jaro")).toBe(false);
    expect(isKeyInScope("user:u1:audit", "user:u1")).toBe(true);
  });

  it("normalizes a padded scope before composing or clearing a key", () => {
    expect(scopedCacheKey("  org-jaro  ", "dashboard")).toBe("org-jaro:dashboard");
    expect(isKeyInScope("org-jaro:dashboard", "  org-jaro  ")).toBe(true);
  });
});

describe("outbox flush selection", () => {
  it("flushes queued and errored rows but leaves conflicts for the user", () => {
    const rows = [row(1, "a"), row(2, "b", "conflict"), row(3, "c", "error"), row(4, "d")];
    expect(selectFlushBatch(rows).map((item) => item.id)).toEqual([1, 3, 4]);
  });

  it("keeps a batch inside the /api/sync limit", () => {
    const rows = Array.from({ length: OUTBOX_BATCH_LIMIT + 7 }, (_, index) =>
      row(index + 1, `key-${index + 1}`),
    );
    const batch = selectFlushBatch(rows);
    expect(batch).toHaveLength(OUTBOX_BATCH_LIMIT);
    expect(batch[0]?.id).toBe(1);
  });

  it("returns nothing for a non-positive limit", () => {
    expect(selectFlushBatch([row(1, "a")], 0)).toEqual([]);
  });
});

describe("sync result planning", () => {
  it("matches by idempotency key, not by array position", () => {
    const rows = [row(1, "a"), row(2, "b"), row(3, "c")];
    const results = [
      result("c", "error", "rejected"),
      result("a", "synced"),
      result("b", "duplicate"),
    ];
    expect(planSyncResults(rows, results)).toEqual([
      { kind: "remove", id: 1, idempotencyKey: "a" },
      { kind: "remove", id: 2, idempotencyKey: "b" },
      { kind: "retry", id: 3, idempotencyKey: "c", message: "rejected" },
    ]);
  });

  it("keeps rows the server did not answer for", () => {
    const rows = [row(1, "a"), row(2, "missing")];
    expect(planSyncResults(rows, [result("a", "synced")])).toEqual([
      { kind: "remove", id: 1, idempotencyKey: "a" },
    ]);
  });

  it("surfaces conflicts with a dismissible message and never removes them", () => {
    expect(planSyncResults([row(1, "a")], [result("a", "conflict")])).toEqual([
      {
        kind: "conflict",
        id: 1,
        idempotencyKey: "a",
        message: "The server rejected this movement.",
      },
    ]);
  });

  it("does not act on a row that was never persisted", () => {
    const unsaved: QueueRowLike = { idempotencyKey: "a", status: "queued", attempts: 0 };
    expect(planSyncResults([unsaved], [result("a", "synced")])).toEqual([]);
  });

  it("ignores results for keys outside the batch", () => {
    expect(planSyncResults([row(1, "a")], [result("z", "synced")])).toEqual([]);
  });
});

describe("transport failure classification", () => {
  it("pauses on an expired session", () => {
    expect(classifyTransportFailure(401)).toBe("unauthorized");
  });

  it("treats a transport throw and the worker offline envelope as offline", () => {
    expect(classifyTransportFailure(0)).toBe("offline");
    expect(classifyTransportFailure(503, "offline")).toBe("offline");
  });

  it("keeps real server failures retryable but distinct", () => {
    expect(classifyTransportFailure(503, "server_error")).toBe("server");
    expect(classifyTransportFailure(500)).toBe("server");
  });
});
