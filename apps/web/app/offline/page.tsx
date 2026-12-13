import { Leaf, WifiOff } from "lucide-react";
import Link from "next/link";

export default function OfflinePage() {
  return (
    <main className="paper-grid flex min-h-dvh items-center justify-center px-6">
      <div className="w-full max-w-md border border-line bg-raised p-8 shadow-lift">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-leaf text-celery">
          <Leaf size={18} strokeWidth={1.8} />
        </span>
        <p className="mt-6 font-mono text-[12px] uppercase tracking-[0.2em] text-muted">Offline</p>
        <h1 className="mt-2 font-display text-3xl tracking-[-0.02em]">The ledger is still here.</h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">
          This screen was not cached yet. Open the last screen to see the stock saved on this
          device; queued movements stay here and sync when the connection returns.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          Signing in again needs a connection. If your session expired, your queued movements are
          kept until you can sign in.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex h-9 items-center justify-center rounded-sm bg-leaf px-4 text-sm font-semibold text-paper transition-colors hover:bg-leaf-deep"
        >
          Open the last screen
        </Link>
        <div className="mt-6 flex items-center gap-2 border-t border-line pt-4 font-mono text-[12px] uppercase tracking-[0.14em] text-muted">
          <WifiOff size={14} />
          No network
        </div>
      </div>
    </main>
  );
}
