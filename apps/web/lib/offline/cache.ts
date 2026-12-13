// Cache reads/writes are best-effort: a private-mode browser or a denied quota
// must never break the online path. Callers treat null as "not cached".

import type { CatalogSnapshot } from "@/lib/client/types";
import { getDb } from "./db";
import { cacheScopePrefix } from "./tenant";

export interface CachedValue<T> {
  data: T;
  updatedAt: number;
}

export async function cacheGet<T>(key: string): Promise<CachedValue<T> | null> {
  try {
    const row = await getDb().apiCache.get(key);
    if (!row) return null;
    return { data: row.data as T, updatedAt: row.updatedAt };
  } catch {
    return null;
  }
}

export async function cachePut(key: string, data: unknown): Promise<void> {
  try {
    await getDb().apiCache.put({ key, data, updatedAt: Date.now() });
  } catch {
    // Cache is an optimisation, never a requirement.
  }
}

export async function cacheRemove(key: string): Promise<void> {
  try {
    await getDb().apiCache.delete(key);
  } catch {
    // ignore
  }
}

export async function cacheClearApi(): Promise<void> {
  try {
    await getDb().apiCache.clear();
  } catch {
    // ignore
  }
}

export async function getCatalogCache(orgId: string): Promise<CachedValue<CatalogSnapshot> | null> {
  try {
    const row = await getDb().catalog.get(orgId);
    if (!row) return null;
    return { data: row.snapshot, updatedAt: row.updatedAt };
  } catch {
    return null;
  }
}

export async function putCatalogCache(orgId: string, snapshot: CatalogSnapshot): Promise<void> {
  try {
    await getDb().catalog.put({ key: orgId, snapshot, updatedAt: Date.now() });
  } catch {
    // ignore
  }
}

export async function getMeta(key: string): Promise<string | number | null> {
  try {
    const row = await getDb().meta.get(key);
    return row?.value ?? null;
  } catch {
    return null;
  }
}

export async function setMeta(key: string, value: string | number): Promise<void> {
  try {
    await getDb().meta.put({ key, value });
  } catch {
    // ignore
  }
}

/**
 * Clear cached reads for one organization. Queued movements live in the
 * outbox and are deliberately never touched here.
 */
export async function clearCaches(orgId: string): Promise<void> {
  try {
    const prefix = cacheScopePrefix(orgId);
    if (!prefix) return;
    const db = getDb();
    const keys = await db.apiCache.filter((row) => row.key.startsWith(prefix)).primaryKeys();
    await db.apiCache.bulkDelete(keys);
    await db.catalog.delete(orgId);
    await db.meta.delete(`lastCatalogSync:${orgId}`);
    await db.meta.delete(`lastSyncedAt:${orgId}`);
  } catch {
    // ignore
  }
}
