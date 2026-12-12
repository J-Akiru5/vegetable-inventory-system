import { AppShell } from "@/components/shell/app-shell";
import { SyncProvider } from "@/lib/offline/sync";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SyncProvider>
      <AppShell>{children}</AppShell>
    </SyncProvider>
  );
}
