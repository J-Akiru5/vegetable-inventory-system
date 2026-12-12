import { Leaf, WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <main className="paper-grid flex min-h-dvh items-center justify-center px-6">
      <div className="w-full max-w-md border border-line bg-raised p-8 shadow-lift">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-leaf text-celery">
          <Leaf size={18} strokeWidth={1.8} />
        </span>
        <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.2em] text-muted">
          Offline
        </p>
        <h1 className="mt-2 font-display text-3xl tracking-[-0.02em]">The ledger is still here.</h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">
          This page was not cached yet. Return to the dashboard to see the last known stock; queued
          movements will sync when the connection returns.
        </p>
        <div className="mt-6 flex items-center gap-2 border-t border-line pt-4 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
          <WifiOff size={14} />
          No network
        </div>
      </div>
    </main>
  );
}
