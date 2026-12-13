"use client";

import { cn } from "@vis/ui";
import { LogIn, RefreshCw, TriangleAlert } from "lucide-react";
import { relativeTime } from "@/lib/client/format";
import { useSync } from "@/lib/offline/sync";

export function SyncChip({
  variant = "compact",
  surface = "paper",
}: {
  variant?: "compact" | "full";
  surface?: "paper" | "dark";
}) {
  const { online, syncing, authRequired, pending, conflicts, lastSyncedAt, flush } = useSync();

  const tone =
    authRequired || conflicts > 0 ? "bad" : !online ? "warn" : pending > 0 ? "warn" : "good";
  const dot = tone === "bad" ? "bg-beet" : tone === "warn" ? "bg-carrot" : "bg-celery";
  const label = authRequired
    ? pending > 0
      ? `Sign in · ${pending} queued`
      : "Sign in again"
    : conflicts > 0
      ? `${conflicts} conflict${conflicts === 1 ? "" : "s"}`
      : !online
        ? pending > 0
          ? `Offline · ${pending} queued`
          : "Offline"
        : syncing
          ? "Syncing…"
          : pending > 0
            ? `${pending} queued`
            : variant === "full"
              ? lastSyncedAt
                ? `Synced ${relativeTime(lastSyncedAt)}`
                : "Up to date"
              : "Synced";
  const canFlush = online && pending > 0 && !syncing && !authRequired;
  const queuedStayLabel =
    pending > 0
      ? `${pending} queued movement${pending === 1 ? "" : "s"} ${pending === 1 ? "stays" : "stay"} on this device until you sign in again.`
      : "Queued movements stay on this device until you sign in again.";
  const title = authRequired
    ? `Your session expired. ${queuedStayLabel}`
    : canFlush
      ? `${pending} movement${pending === 1 ? "" : "s"} waiting. Sync now.`
      : conflicts > 0
        ? "Some queued movements need attention in More → Sync."
        : !online
          ? "Offline. New movements are saved on this device."
          : lastSyncedAt
            ? `Last sync ${relativeTime(lastSyncedAt)}.`
            : "No movement sync yet. Recorded movements sync immediately when online.";

  return (
    <button
      type="button"
      disabled={!canFlush}
      onClick={() => {
        if (canFlush) void flush();
      }}
      title={title}
      aria-label={`${label}. ${title}`}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 font-mono text-[12px] uppercase tracking-[0.1em] transition-colors disabled:cursor-default",
        surface === "dark"
          ? "border-on-dark/15 text-on-dark/80 enabled:hover:bg-on-dark/10"
          : "border-line bg-raised text-ink-soft enabled:hover:border-ink/25",
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dot)} aria-hidden="true" />
      <span className="whitespace-nowrap">{label}</span>
      {syncing ? (
        <RefreshCw
          size={11}
          className="animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : null}
      {!syncing && authRequired ? <LogIn size={11} aria-hidden="true" /> : null}
      {!syncing && canFlush ? <RefreshCw size={11} aria-hidden="true" /> : null}
      {conflicts > 0 ? <TriangleAlert size={11} aria-hidden="true" /> : null}
    </button>
  );
}
