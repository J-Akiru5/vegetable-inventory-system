// Persistent outbox for movement mutations. A queued item keeps its
// idempotency key across reloads, so the server can deduplicate exactly once.

import type { MovementInput } from "@/lib/client/types";
import { getDb, type OutboxRow } from "./db";

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Very old browsers: still unique enough for a single local device.
  return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function enqueueMovement(payload: MovementInput, productName?: string): Promise<void> {
  try {
    const db = getDb();
    const existing = await db.outbox.where("idempotencyKey").equals(payload.idempotencyKey).first();
    if (existing) return;
    const now = Date.now();
    await db.outbox.add({
      idempotencyKey: payload.idempotencyKey,
      payload,
      status: "queued",
      attempts: 0,
      createdAt: now,
      updatedAt: now,
      productName,
    });
  } catch {
    // If IndexedDB is unavailable we cannot queue; the caller surfaces the failure.
    throw new Error("Could not save the movement offline. IndexedDB is unavailable.");
  }
}

export async function listOutbox(): Promise<OutboxRow[]> {
  try {
    return await getDb().outbox.orderBy("createdAt").toArray();
  } catch {
    return [];
  }
}

export async function countPending(): Promise<number> {
  try {
    const db = getDb();
    const queued = await db.outbox.where("status").anyOf("queued", "error").count();
    return queued;
  } catch {
    return 0;
  }
}

export async function countConflicts(): Promise<number> {
  try {
    return await getDb().outbox.where("status").equals("conflict").count();
  } catch {
    return 0;
  }
}

export async function removeOutbox(id: number): Promise<void> {
  try {
    await getDb().outbox.delete(id);
  } catch {
    // ignore
  }
}

export async function markAttempt(id: number, message: string): Promise<void> {
  try {
    const db = getDb();
    const row = await db.outbox.get(id);
    if (!row) return;
    await db.outbox.update(id, {
      status: "error",
      attempts: row.attempts + 1,
      updatedAt: Date.now(),
      message,
    });
  } catch {
    // ignore
  }
}

export async function markConflict(id: number, message: string): Promise<void> {
  try {
    const db = getDb();
    const row = await db.outbox.get(id);
    if (!row) return;
    await db.outbox.update(id, {
      status: "conflict",
      attempts: row.attempts + 1,
      updatedAt: Date.now(),
      message,
    });
  } catch {
    // ignore
  }
}

export async function markQueuedForRetry(id: number): Promise<void> {
  try {
    await getDb().outbox.update(id, { status: "queued", updatedAt: Date.now() });
  } catch {
    // ignore
  }
}
