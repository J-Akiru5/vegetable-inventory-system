// Pure outbox policy. No Dexie or React imports, so the queue rules can be
// unit-tested in Node and shared by the sync provider without side effects.
//
// The queue is never trimmed by a transport failure. A row is removed only
// when the server explicitly reports "synced" or "duplicate" for its
// idempotency key; a missing answer keeps the row exactly as it was.

export const OUTBOX_BATCH_LIMIT = 50;

export const CONFLICT_FALLBACK_MESSAGE = "The server rejected this movement.";
export const RETRY_FALLBACK_MESSAGE = "The server could not record this movement.";
export const OFFLINE_RETRY_MESSAGE = "No connection. Will retry.";

export type OutboxStatus = "queued" | "conflict" | "error";
export type SyncResultStatus = "synced" | "duplicate" | "conflict" | "error";

export interface QueueRowLike {
  id?: number;
  idempotencyKey: string;
  status: OutboxStatus;
  attempts: number;
}

export interface SyncResultLike {
  idempotencyKey: string;
  status: SyncResultStatus;
  message?: string;
}

export type QueueAction =
  | { kind: "remove"; id: number; idempotencyKey: string }
  | { kind: "conflict"; id: number; idempotencyKey: string; message: string }
  | { kind: "retry"; id: number; idempotencyKey: string; message: string };

export type TransportFailure = "unauthorized" | "offline" | "server";

export function isFlushable(status: OutboxStatus): boolean {
  return status === "queued" || status === "error";
}

/**
 * Queued and errored rows are eligible; conflicts stay visible until the user
 * resolves them. The cap keeps one request inside the /api/sync contract.
 */
export function selectFlushBatch<T extends QueueRowLike>(
  rows: readonly T[],
  limit = OUTBOX_BATCH_LIMIT,
): T[] {
  if (limit <= 0) return [];
  const batch: T[] = [];
  for (const row of rows) {
    if (!isFlushable(row.status)) continue;
    batch.push(row);
    if (batch.length >= limit) break;
  }
  return batch;
}

/**
 * Translate per-key sync results into queue mutations. Matching is by
 * idempotency key, never by array position, so a reordered or partial server
 * response cannot remove the wrong movement. Rows without a result are left
 * untouched for the next flush.
 */
export function planSyncResults(
  rows: readonly QueueRowLike[],
  results: readonly SyncResultLike[],
): QueueAction[] {
  const byKey = new Map<string, SyncResultLike>();
  for (const result of results) byKey.set(result.idempotencyKey, result);

  const actions: QueueAction[] = [];
  for (const row of rows) {
    if (row.id === undefined) continue;
    const result = byKey.get(row.idempotencyKey);
    if (!result) continue;
    if (result.status === "synced" || result.status === "duplicate") {
      actions.push({ kind: "remove", id: row.id, idempotencyKey: row.idempotencyKey });
    } else if (result.status === "conflict") {
      actions.push({
        kind: "conflict",
        id: row.id,
        idempotencyKey: row.idempotencyKey,
        message: result.message ?? CONFLICT_FALLBACK_MESSAGE,
      });
    } else {
      actions.push({
        kind: "retry",
        id: row.id,
        idempotencyKey: row.idempotencyKey,
        message: result.message ?? RETRY_FALLBACK_MESSAGE,
      });
    }
  }
  return actions;
}

/**
 * A 401 pauses the queue (the rows and their idempotency keys stay intact).
 * A 0 status is a real transport failure, and the service worker reports its
 * offline envelope as 503 with code "offline" so a GET read can fall back to
 * Dexie without masquerading as a server bug.
 */
export function classifyTransportFailure(status: number, code?: string | null): TransportFailure {
  if (status === 401) return "unauthorized";
  if (status === 0) return "offline";
  if (status === 503 && code === "offline") return "offline";
  return "server";
}
