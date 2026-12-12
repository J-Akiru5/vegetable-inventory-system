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
import type { MemberRole, Permission, SessionData, SessionResponse } from "@/lib/client/types";

interface AuthContextValue {
  session: SessionData | null;
  loading: boolean;
  ready: boolean;
  can: (permission: Permission) => boolean;
  canAny: (...permissions: Permission[]) => boolean;
  hasRole: (...roles: MemberRole[]) => boolean;
  switchOrg: (orgId: string) => Promise<void>;
  adoptSession: (session: SessionData) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isSignedIn(value: SessionResponse): value is SessionData {
  return value.authenticated;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.session();
      setSession(isSignedIn(response) ? response : null);
    } catch {
      setSession(null);
    } finally {
      setLoading(false);
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const adoptSession = useCallback((next: SessionData) => {
    setSession(next);
    setReady(true);
    setLoading(false);
  }, []);

  const switchOrg = useCallback(async (orgId: string) => {
    const response = await api.switchOrg(orgId);
    setSession(response.session);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      loading,
      ready,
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
    [session, loading, ready, switchOrg, adoptSession, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
