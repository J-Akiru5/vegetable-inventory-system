"use client";

// Network-first resource hook with a Dexie fallback. If the network fails and a
// cached copy exists, the cached copy is shown and marked as such; the hook
// never presents cached data as fresh server truth.
//
// Cache keys are scoped to the active organization (or to the signed-in user
// when a platform admin has no active organization). A signed-out session has
// no scope, so cached rows are never read or written across tenants.

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { cacheGet, cachePut } from "@/lib/offline/cache";
import { classifyTransportFailure } from "@/lib/offline/queue";
import { useSync } from "@/lib/offline/sync";
import { cacheScopeFor, scopedCacheKey } from "@/lib/offline/tenant";
import { ApiError, describeError } from "./api";

export interface ResourceState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  fromCache: boolean;
  updatedAt: number | null;
  /** True when the last attempt was refused with 401; the shell asks for a re-login. */
  unauthorized: boolean;
  refresh: () => void;
}

export function useResource<T>(
  key: string | null,
  fetcher: () => Promise<T>,
  options: { cache?: boolean; enabled?: boolean } = {},
): ResourceState<T> {
  const { cache = true, enabled = true } = options;
  const { dataVersion, reportUnauthorized } = useSync();
  const { session } = useAuth();
  const scope = cacheScopeFor(
    session ? { orgId: session.org?.id ?? null, userId: session.user.id } : null,
  );
  const scopedKey = scope && key ? scopedCacheKey(scope, key) : null;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(key && enabled));
  const [fromCache, setFromCache] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);
  const [nonce, setNonce] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const dataRef = useRef<T | null>(null);
  const keyRef = useRef<string | null>(scopedKey);

  const refresh = useCallback(() => setNonce((value) => value + 1), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: nonce and dataVersion are revalidation triggers, not values read in the effect body
  useEffect(() => {
    if (!scopedKey) {
      // A missing session must not leave a previous tenant's rows on screen.
      if (keyRef.current !== null) {
        keyRef.current = null;
        dataRef.current = null;
        setData(null);
        setError(null);
        setFromCache(false);
        setUpdatedAt(null);
        setUnauthorized(false);
        setLoading(false);
      }
      return;
    }
    if (!enabled) return;
    let cancelled = false;
    const activeKey = scopedKey;

    if (keyRef.current !== scopedKey) {
      keyRef.current = scopedKey;
      dataRef.current = null;
      setData(null);
      setError(null);
      setFromCache(false);
      setUpdatedAt(null);
      setUnauthorized(false);
    }

    setLoading(true);

    (async () => {
      let hadCached = false;
      if (cache) {
        const cached = await cacheGet<T>(activeKey);
        if (cancelled) return;
        if (cached) {
          hadCached = true;
          dataRef.current = cached.data;
          setData(cached.data);
          setUpdatedAt(cached.updatedAt);
          setFromCache(true);
          setLoading(false);
        }
      }

      const onlineNow = typeof navigator === "undefined" ? true : navigator.onLine;
      if (!onlineNow) {
        if (!cancelled) {
          setLoading(false);
          if (!hadCached && !dataRef.current) {
            setError("You are offline and this screen has not been cached yet.");
          }
        }
        return;
      }

      try {
        const fresh = await fetcherRef.current();
        if (cancelled) return;
        dataRef.current = fresh;
        setData(fresh);
        setError(null);
        setFromCache(false);
        setUpdatedAt(Date.now());
        setUnauthorized(false);
        if (cache) await cachePut(activeKey, fresh);
      } catch (caught) {
        if (cancelled) return;
        const failure =
          caught instanceof ApiError
            ? classifyTransportFailure(caught.status, caught.code)
            : "server";
        if (failure === "unauthorized") {
          setUnauthorized(true);
          reportUnauthorized();
        }
        if (!hadCached && !dataRef.current) {
          setError(
            failure === "offline"
              ? "You are offline and this screen has not been cached yet."
              : describeError(caught),
          );
        }
        if (hadCached || dataRef.current) setFromCache(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [scopedKey, enabled, cache, nonce, dataVersion, reportUnauthorized]);

  return { data, error, loading, fromCache, updatedAt, unauthorized, refresh };
}
