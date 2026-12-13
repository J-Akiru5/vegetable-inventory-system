"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api } from "@/lib/client/api";
import {
  clearSessionSnapshot,
  readSessionSnapshot,
  resolveSessionStartup,
  type SessionProbe,
  saveSessionSnapshot,
  sessionSnapshotStorage,
  writeSessionSnapshot,
} from "@/lib/client/session-cache";
import type { MemberRole, Permission, SessionData } from "@/lib/client/types";

interface AuthContextValue {
  session: SessionData | null;
  loading: boolean;
  ready: boolean;
  /** The last session probe could not reach the server. */
  offline: boolean;
  /** The active session was restored from this device's snapshot. */
  stale: boolean;
  /** When that snapshot was saved, so the UI can say "as of ...". */
  staleSince: string | null;
  can: (permission: Permission) => boolean;
  canAny: (...permissions: Permission[]) => boolean;
  hasRole: (...roles: MemberRole[]) => boolean;
  switchOrg: (orgId: string) => Promise<void>;
  adoptSession: (session: SessionData) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);
  const [stale, setStale] = useState(false);
  const [staleSince, setStaleSince] = useState<string | null>(null);

  const applyProbe = useCallback((probe: SessionProbe) => {
    const storage = sessionSnapshotStorage();
    const outcome = resolveSessionStartup(probe, readSessionSnapshot(storage));
    if (outcome.clear) clearSessionSnapshot(storage);
    if (outcome.persist) writeSessionSnapshot(storage, outcome.persist);
    setSession(outcome.session);
    setOffline(outcome.offline);
    setStale(outcome.stale);
    setStaleSince(outcome.staleSince);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      let probe: SessionProbe;
      try {
        probe = { ok: true, response: await api.session() };
      } catch (error) {
        probe = { ok: false, error };
      }
      applyProbe(probe);
    } finally {
      setLoading(false);
      setReady(true);
    }
  }, [applyProbe]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const adoptSession = useCallback((next: SessionData) => {
    saveSessionSnapshot(next);
    setSession(next);
    setOffline(false);
    setStale(false);
    setStaleSince(null);
    setReady(true);
    setLoading(false);
  }, []);

  const switchOrg = useCallback(async (orgId: string) => {
    const response = await api.switchOrg(orgId);
    // Replace the slot before publishing the new org. If storage refuses the
    // write, drop the old snapshot instead of leaving tenant A behind.
    saveSessionSnapshot(response.session);
    setSession(response.session);
    setOffline(false);
    setStale(false);
    setStaleSince(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      loading,
      ready,
      offline,
      stale,
      staleSince,
      can: (permission) => Boolean(session?.permissions.includes(permission)),
      canAny: (...permissions) =>
        Boolean(
          session && permissions.some((permission) => session.permissions.includes(permission)),
        ),
      hasRole: (...roles) => Boolean(session?.org?.role && roles.includes(session.org.role)),
      switchOrg,
      adoptSession,
      refresh,
    }),
    [session, loading, ready, offline, stale, staleSince, switchOrg, adoptSession, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
