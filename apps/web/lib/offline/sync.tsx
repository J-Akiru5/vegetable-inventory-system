"use client";

// The single source of client truth for connectivity, the offline outbox and
// the cached catalog. Pages use this instead of reading navigator/Dexie directly.

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { ApiError, api, describeError } from "@/lib/client/api";
import type {
  CatalogSnapshot,
  MovementInput,
  SubmitMovementResult,
  SyncResponse,
} from "@/lib/client/types";
import { clearCaches, getCatalogCache, getMeta, putCatalogCache, setMeta } from "./cache";
import type { OutboxRow } from "./db";
import {
  countConflicts,
  countPending,
  enqueueMovement,
  listOutbox,
  markAttempt,
  markConflict,
  markQueuedForRetry,
  newIdempotencyKey,
  removeOutbox,
} from "./outbox";

const SYNC_INTERVAL_MS = 30_000;
const CATALOG_INTERVAL_MS = 5 * 60_000;

interface SyncContextValue {
  online: boolean;
  syncing: boolean;
  pending: number;
  conflicts: number;
  lastSyncedAt: number | null;
  lastCatalogSync: number | null;
  dataVersion: number;
  catalog: CatalogSnapshot | null;
  outbox: OutboxRow[];
  refreshCatalog: () => Promise<void>;
  refreshOutbox: () => Promise<void>;
  flush: () => Promise<void>;
  dismissConflict: (id: number) => Promise<void>;
  retryConflict: (id: number) => Promise<void>;
  clearLocalCache: () => Promise<void>;
  submitMovement: (input: MovementInput, productName?: string) => Promise<SubmitMovementResult>;
  notifyDataChanged: () => void;
}

const SyncContext = createContext<SyncContextValue | null>(null);

export function SyncProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const orgId = session?.org?.id ?? null;
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [pending, setPending] = useState(0);
  const [conflicts, setConflicts] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [lastCatalogSync, setLastCatalogSync] = useState<number | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [catalog, setCatalog] = useState<CatalogSnapshot | null>(null);
  const [outbox, setOutbox] = useState<OutboxRow[]>([]);
  const flushingRef = useRef(false);

  const notifyDataChanged = useCallback(() => {
    setDataVersion((version) => version + 1);
  }, []);

  const refreshOutbox = useCallback(async () => {
    if (!orgId) {
      setOutbox([]);
      setPending(0);
      setConflicts(0);
      return;
    }
    const [items, pendingCount, conflictCount] = await Promise.all([
      listOutbox(orgId),
      countPending(orgId),
      countConflicts(orgId),
    ]);
    setOutbox(items);
    setPending(pendingCount);
    setConflicts(conflictCount);
  }, [orgId]);

  const refreshCatalog = useCallback(async () => {
    if (!orgId) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    try {
      const snapshot = await api.catalog();
      await putCatalogCache(orgId, snapshot);
      setCatalog(snapshot);
      const now = Date.now();
      setLastCatalogSync(now);
      await setMeta(`lastCatalogSync:${orgId}`, now);
    } catch {
      // Offline or the API is not up yet: the cached catalog stays authoritative.
    }
  }, [orgId]);

  const applyResults = useCallback(
    async (items: OutboxRow[], results: SyncResponse["results"]) => {
      let anySynced = false;
      for (const item of items) {
        const result = results.find((entry) => entry.idempotencyKey === item.idempotencyKey);
        if (!result) continue;
        if (result.status === "synced" || result.status === "duplicate") {
          if (item.id !== undefined) await removeOutbox(item.id);
          anySynced = true;
        } else if (result.status === "conflict") {
          if (item.id !== undefined) {
            await markConflict(item.id, result.message ?? "The server rejected this movement.");
          }
        } else if (item.id !== undefined) {
          await markAttempt(
            item.id,
            result.message ?? "The server could not record this movement.",
          );
        }
      }
      if (anySynced) {
        const now = Date.now();
        setLastSyncedAt(now);
        await setMeta(`lastSyncedAt:${orgId}`, now);
        setDataVersion((version) => version + 1);
      }
    },
    [orgId],
  );

  const flush = useCallback(async () => {
    if (!orgId) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    if (flushingRef.current) return;
    flushingRef.current = true;
    let started = false;
    try {
      const all = await listOutbox(orgId);
      const batch = all
        .filter((item) => item.status === "queued" || item.status === "error")
        .slice(0, 50);
      if (batch.length === 0) return;
      started = true;
      setSyncing(true);

      let results: SyncResponse["results"] | null = null;
      try {
        const response = await api.sync(batch.map((item) => item.payload));
        results = response.results;
      } catch (error) {
        if (error instanceof ApiError && error.isNetworkError) {
          for (const item of batch) {
            if (item.id !== undefined) await markAttempt(item.id, "No connection. Will retry.");
          }
          return;
        }
        if (error instanceof ApiError && error.isUnauthorized) {
          return; // keep the queue; the user must log in again
        }
        if (error instanceof ApiError && error.status === 404) {
          // The batch endpoint is missing (older backend): fall back to one by one.
          results = [];
          for (const item of batch) {
            try {
              const response = await api.createMovement(item.payload);
              results.push({
                idempotencyKey: item.idempotencyKey,
                status: response.duplicate ? "duplicate" : "synced",
                movement: response.movement,
              });
            } catch (singleError) {
              if (singleError instanceof ApiError && singleError.isNetworkError) {
                for (const rest of batch.slice(batch.indexOf(item))) {
                  if (rest.id !== undefined) {
                    await markAttempt(rest.id, "No connection. Will retry.");
                  }
                }
                break;
              }
              if (singleError instanceof ApiError && singleError.status === 409) {
                results.push({
                  idempotencyKey: item.idempotencyKey,
                  status: "conflict",
                  message: singleError.message,
                });
              } else {
                results.push({
                  idempotencyKey: item.idempotencyKey,
                  status: "error",
                  message: describeError(singleError),
                });
              }
            }
          }
        } else {
          for (const item of batch) {
            if (item.id !== undefined) await markAttempt(item.id, describeError(error));
          }
          return;
        }
      }

      if (results) await applyResults(batch, results);
    } finally {
      flushingRef.current = false;
      if (started) setSyncing(false);
      await refreshOutbox();
    }
  }, [applyResults, orgId, refreshOutbox]);

  const submitMovement = useCallback(
    async (input: MovementInput, productName?: string): Promise<SubmitMovementResult> => {
      const idempotencyKey = input.idempotencyKey || newIdempotencyKey();
      if (!orgId) throw new Error("Choose an organization first");
      const payload: MovementInput = { ...input, idempotencyKey };
      const offlineNow = typeof navigator !== "undefined" && !navigator.onLine;
      if (offlineNow) {
        await enqueueMovement(orgId, payload, productName);
        await refreshOutbox();
        return { status: "queued", idempotencyKey };
      }
      try {
        const response = await api.createMovement(payload);
        setDataVersion((version) => version + 1);
        void refreshCatalog();
        return {
          status: response.duplicate ? "duplicate" : "synced",
          movement: response.movement,
          idempotencyKey,
        };
      } catch (error) {
        if (error instanceof ApiError && error.isNetworkError) {
          await enqueueMovement(orgId, payload, productName);
          await refreshOutbox();
          return { status: "queued", idempotencyKey };
        }
        throw error;
      }
    },
    [orgId, refreshCatalog, refreshOutbox],
  );

  const dismissConflict = useCallback(
    async (id: number) => {
      await removeOutbox(id);
      await refreshOutbox();
    },
    [refreshOutbox],
  );

  const retryConflict = useCallback(
    async (id: number) => {
      await markQueuedForRetry(id);
      await refreshOutbox();
      await flush();
    },
    [flush, refreshOutbox],
  );

  const clearLocalCache = useCallback(async () => {
    if (!orgId) return;
    await clearCaches(orgId);
    setCatalog(null);
    setLastCatalogSync(null);
    await refreshCatalog();
  }, [orgId, refreshCatalog]);

  // Hydrate from IndexedDB, then wire connectivity and periodic sync.
  useEffect(() => {
    let cancelled = false;
    setOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    setCatalog(null);
    setOutbox([]);
    setPending(0);
    setConflicts(0);
    setLastSyncedAt(null);
    setLastCatalogSync(null);
    if (!orgId) return;

    (async () => {
      const cached = await getCatalogCache(orgId);
      if (!cancelled && cached) {
        setCatalog(cached.data);
        setLastCatalogSync(cached.updatedAt);
      }
      const last = await getMeta(`lastSyncedAt:${orgId}`);
      if (!cancelled && typeof last === "number") setLastSyncedAt(last);
      await refreshOutbox();
      if (typeof navigator === "undefined" || !navigator.onLine) return;
      await refreshCatalog();
      await flush();
    })();

    const handleOnline = () => {
      setOnline(true);
      void refreshCatalog();
      void flush();
    };
    const handleOffline = () => setOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    const syncTimer = window.setInterval(() => {
      void refreshOutbox();
      if (navigator.onLine) void flush();
    }, SYNC_INTERVAL_MS);
    const catalogTimer = window.setInterval(() => {
      if (navigator.onLine) void refreshCatalog();
    }, CATALOG_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.clearInterval(syncTimer);
      window.clearInterval(catalogTimer);
    };
  }, [flush, orgId, refreshCatalog, refreshOutbox]);

  // Service worker is registered in production only: in dev it would serve
  // stale hashed chunks and break hot reloading.
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const timer = window.setTimeout(() => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // PWA support is progressive; the app still works without it.
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const value: SyncContextValue = {
    online,
    syncing,
    pending,
    conflicts,
    lastSyncedAt,
    lastCatalogSync,
    dataVersion,
    catalog,
    outbox,
    refreshCatalog,
    refreshOutbox,
    flush,
    dismissConflict,
    retryConflict,
    clearLocalCache,
    submitMovement,
    notifyDataChanged,
  };

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const context = useContext(SyncContext);
  if (!context) throw new Error("useSync must be used inside SyncProvider");
  return context;
}
