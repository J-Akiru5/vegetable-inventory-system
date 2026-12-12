"use client";

// Network-first resource hook with a Dexie fallback. If the network fails and a
// cached copy exists, the cached copy is shown and marked as such; the hook
// never presents cached data as fresh server truth.

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { cacheGet, cachePut } from "@/lib/offline/cache";
import { useSync } from "@/lib/offline/sync";
import { describeError } from "./api";

export interface ResourceState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  fromCache: boolean;
  updatedAt: number | null;
  refresh: () => void;
}

export function useResource<T>(
  key: string | null,
  fetcher: () => Promise<T>,
  options: { cache?: boolean; enabled?: boolean } = {},
): ResourceState<T> {
  const { cache = true, enabled = true } = options;
  const { dataVersion } = useSync();
  const { session } = useAuth();
  const orgId = session?.org?.id ?? "signed-out";
  const scopedKey = key ? `${orgId}:${key}` : null;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(key && enabled));
  const [fromCache, setFromCache] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [nonce, setNonce] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const dataRef = useRef<T | null>(null);
  const keyRef = useRef<string | null>(scopedKey);

  const refresh = useCallback(() => setNonce((value) => value + 1), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: nonce and dataVersion are revalidation triggers, not values read in the effect body
  useEffect(() => {
    if (!scopedKey || !enabled) return;
    let cancelled = false;
    const activeKey = scopedKey;

    if (keyRef.current !== scopedKey) {
      keyRef.current = scopedKey;
      dataRef.current = null;
      setData(null);
      setError(null);
      setFromCache(false);
      setUpdatedAt(null);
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
        if (cache) await cachePut(activeKey, fresh);
      } catch (caught) {
        if (cancelled) return;
        if (!hadCached && !dataRef.current) setError(describeError(caught));
        setFromCache(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [scopedKey, enabled, cache, nonce, dataVersion]);

  return { data, error, loading, fromCache, updatedAt, refresh };
}
