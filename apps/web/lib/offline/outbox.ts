// Persistent outbox for movement mutations. A queued item keeps its
// idempotency key across reloads, so the server can deduplicate exactly once.
// Every row carries its organization so switching tenants never posts a queued
// movement into the wrong ledger.

import type { MovementInput } from "@/lib/client/types";
import { getDb, type OutboxRow } from "./db";

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function enqueueMovement(
  orgId: string,
  payload: MovementInput,
  productName?: string,
): Promise<void> {
  if (!orgId) {
    throw new Error("A queued movement needs an organization.");
  }
  if (!payload.idempotencyKey) {
    throw new Error("A queued movement needs an idempotency key.");
  }
  try {
    const db = getDb();
    const existing = await db.outbox.where("idempotencyKey").equals(payload.idempotencyKey).first();
    if (existing) return;
    const now = Date.now();
    await db.outbox.add({
      orgId,
      idempotencyKey: payload.idempotencyKey,
      payload,
      status: "queued",
      attempts: 0,
      createdAt: now,
      updatedAt: now,
      productName,
    });
  } catch {
    throw new Error("Could not save the movement offline. IndexedDB is unavailable.");
  }
}

export async function listOutbox(orgId: string): Promise<OutboxRow[]> {
  try {
    return await getDb().outbox.where("orgId").equals(orgId).sortBy("createdAt");
  } catch {
    return [];
  }
}

export async function countPending(orgId: string): Promise<number> {
  try {
    return await getDb()
      .outbox.where("orgId")
      .equals(orgId)
      .filter((row) => row.status === "queued" || row.status === "error")
      .count();
  } catch {
    return 0;
  }
}

export async function countConflicts(orgId: string): Promise<number> {
  try {
    return await getDb()
      .outbox.where("orgId")
      .equals(orgId)
      .filter((row) => row.status === "conflict")
      .count();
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

// A failed attempt only bumps the counter and message. The payload and its
// idempotency key are never rewritten, so the next flush cannot create a
// duplicate movement; the server recognises the same key.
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
