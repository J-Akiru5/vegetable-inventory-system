"use client";

// The single source of client truth for connectivity, the offline outbox and
// the cached catalog. Pages use this instead of reading navigator/Dexie directly.
//
// Auth contract: requests are same-origin and cookie-authenticated by the API
// client. A 401 means the Supabase session is no longer usable, so flushing
// pauses and the queue is preserved until a fresh session arrives. The pause is
// cleared when a new session object is adopted (for example after signing in
// again in the same organization) and the queue resumes immediately.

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
  SessionData,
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
import {
  classifyTransportFailure,
  OFFLINE_RETRY_MESSAGE,
  planSyncResults,
  selectFlushBatch,
} from "./queue";

const SYNC_INTERVAL_MS = 30_000;
const CATALOG_INTERVAL_MS = 5 * 60_000;

interface SyncContextValue {
  online: boolean;
  syncing: boolean;
  /** True when a 401 paused flushing. Queued rows are still on this device. */
  authRequired: boolean;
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
  /** Called by any read path that receives a 401, so the shell can ask for a re-login. */
  reportUnauthorized: () => void;
}

const SyncContext = createContext<SyncContextValue | null>(null);

function failureOf(error: unknown) {
  return error instanceof ApiError ? classifyTransportFailure(error.status, error.code) : "server";
}

export function SyncProvider({ children }: { children: ReactNode }) {
  const { session, can } = useAuth();
  const orgId = session?.org?.id ?? null;
  const canRecordMovements = can("record_movements");
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [pending, setPending] = useState(0);
  const [conflicts, setConflicts] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [lastCatalogSync, setLastCatalogSync] = useState<number | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [catalog, setCatalog] = useState<CatalogSnapshot | null>(null);
  const [outbox, setOutbox] = useState<OutboxRow[]>([]);
  const flushingRef = useRef(false);
  const authRequiredRef = useRef(false);
  const sessionRef = useRef<SessionData | null>(null);
  const pausedSessionRef = useRef<SessionData | null>(null);
  sessionRef.current = session;

  const notifyDataChanged = useCallback(() => {
    setDataVersion((version) => version + 1);
  }, []);

  const reportUnauthorized = useCallback(() => {
    // Remember which session failed. A different session object (a successful
    // re-login or token refresh) is the only thing that lifts the pause.
    pausedSessionRef.current = sessionRef.current;
    authRequiredRef.current = true;
    setAuthRequired(true);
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
    } catch (error) {
      // Offline or the API is not up yet: the cached catalog stays authoritative.
      if (failureOf(error) === "unauthorized") reportUnauthorized();
    }
  }, [orgId, reportUnauthorized]);

  const applyResults = useCallback(
    async (items: OutboxRow[], results: SyncResponse["results"]) => {
      let anySynced = false;
      for (const action of planSyncResults(items, results)) {
        if (action.kind === "remove") {
          await removeOutbox(action.id);
          anySynced = true;
        } else if (action.kind === "conflict") {
          await markConflict(action.id, action.message);
        } else {
          await markAttempt(action.id, action.message);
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
    // An expired session pauses the queue. Do not mark attempts, do not drop
    // rows: the idempotency keys are still valid after the user signs in again.
    if (authRequiredRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    if (flushingRef.current) return;
    flushingRef.current = true;
    let started = false;
    try {
      const batch = selectFlushBatch(await listOutbox(orgId));
      if (batch.length === 0) return;
      started = true;
      setSyncing(true);

      let results: SyncResponse["results"] | null = null;
      try {
        const response = await api.sync(batch.map((item) => item.payload));
        results = response.results;
      } catch (error) {
        const failure = failureOf(error);
        if (failure === "offline") {
          for (const item of batch) {
            if (item.id !== undefined) await markAttempt(item.id, OFFLINE_RETRY_MESSAGE);
          }
          return;
        }
        if (failure === "unauthorized") {
          reportUnauthorized();
          return;
        }
        if (error instanceof ApiError && error.status === 404) {
          // The batch endpoint is missing (older backend): fall back to one by one.
          const fallbackResults: SyncResponse["results"] = [];
          results = fallbackResults;
          for (let index = 0; index < batch.length; index += 1) {
            const item = batch[index];
            try {
              const response = await api.createMovement(item.payload);
              fallbackResults.push({
                idempotencyKey: item.idempotencyKey,
                status: response.duplicate ? "duplicate" : "synced",
                movement: response.movement,
              });
            } catch (singleError) {
              const singleFailure = failureOf(singleError);
              if (singleFailure === "unauthorized") {
                // Items already accepted above stay accepted; everything else
                // keeps its queue row and syncs after the next sign-in.
                reportUnauthorized();
                break;
              }
              if (singleFailure === "offline") {
                for (const rest of batch.slice(index)) {
                  if (rest.id !== undefined) await markAttempt(rest.id, OFFLINE_RETRY_MESSAGE);
                }
                break;
              }
              if (singleError instanceof ApiError && singleError.status === 409) {
                fallbackResults.push({
                  idempotencyKey: item.idempotencyKey,
                  status: "conflict",
                  message: singleError.message,
                });
              } else {
                fallbackResults.push({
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
  }, [applyResults, orgId, refreshOutbox, reportUnauthorized]);

  const submitMovement = useCallback(
    async (input: MovementInput, productName?: string): Promise<SubmitMovementResult> => {
      // The API re-checks this, but the cache/outbox must not let a viewer or
      // signed-out account queue a write that the server would refuse.
      if (session && !canRecordMovements) {
        throw new ApiError(403, "forbidden", "Your role does not allow recording movements.");
      }
      const idempotencyKey = input.idempotencyKey || newIdempotencyKey();
      if (!orgId) throw new Error("Choose an organization first");
      const payload: MovementInput = { ...input, idempotencyKey };
      const offlineNow = typeof navigator !== "undefined" && !navigator.onLine;
      if (!offlineNow && authRequiredRef.current) {
        throw new ApiError(
          401,
          "unauthorized",
          "Your session expired. Sign in again to record movements.",
        );
      }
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
        if (failureOf(error) === "offline") {
          await enqueueMovement(orgId, payload, productName);
          await refreshOutbox();
          return { status: "queued", idempotencyKey };
        }
        if (failureOf(error) === "unauthorized") reportUnauthorized();
        throw error;
      }
    },
    [canRecordMovements, orgId, refreshCatalog, refreshOutbox, reportUnauthorized, session],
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
    // Cached reads only. Queued movements survive "Clear offline cache" and logout.
    await clearCaches(orgId);
    setCatalog(null);
    setLastCatalogSync(null);
    await refreshCatalog();
  }, [orgId, refreshCatalog]);

  // Hydrate from IndexedDB, then wire connectivity and periodic sync.
  useEffect(() => {
    let cancelled = false;
    setOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    authRequiredRef.current = false;
    setAuthRequired(false);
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

  // A different authenticated session (re-login, token refresh, or an org
  // switch that did not remount the provider) proves the 401 is resolved.
  useEffect(() => {
    if (!authRequired) return;
    if (!session || session === pausedSessionRef.current) return;
    authRequiredRef.current = false;
    setAuthRequired(false);
    void flush();
  }, [authRequired, flush, session]);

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
    authRequired,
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
    reportUnauthorized,
  };

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const context = useContext(SyncContext);
  if (!context) throw new Error("useSync must be used inside SyncProvider");
  return context;
}
