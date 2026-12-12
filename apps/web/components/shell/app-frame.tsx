"use client";

import type { ReactNode } from "react";
import { AssistantChatProvider } from "@/components/assistant/assistant-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { SyncProvider } from "@/lib/offline/sync";
import { AppShell } from "./app-shell";

/**
 * Remount the offline layer when the active organization changes, so a cached
 * catalog or outbox row cannot leak across tenants.
 */
export function AppFrame({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return (
    <SyncProvider key={session?.org?.id ?? "signed-out"}>
      <AssistantChatProvider>
        <AppShell>{children}</AppShell>
      </AssistantChatProvider>
    </SyncProvider>
  );
}
