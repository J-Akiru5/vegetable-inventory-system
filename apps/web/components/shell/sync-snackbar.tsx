"use client";

import { LogIn, RefreshCw, TriangleAlert, WifiOff, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/components/providers/language-provider";
import { useSync } from "@/lib/offline/sync";

export type SyncNoticeKind = "session" | "conflicts" | "offline" | "queued" | "syncing" | null;

/**
 * Derives the one thing the phone chrome should say about sync. Returns null
 * when the ledger is quietly up to date, so the snackbar never nags.
 */
export function syncNoticeKind(sync: {
  authRequired: boolean;
  conflicts: number;
  online: boolean;
  pending: number;
  syncing: boolean;
}): SyncNoticeKind {
  if (sync.authRequired) return "session";
  if (sync.conflicts > 0) return "conflicts";
  if (!sync.online) return "offline";
  if (sync.pending > 0) return "queued";
  if (sync.syncing) return "syncing";
  return null;
}

/**
 * Material snackbar for the existing sync state. It reads the shared sync
 * context and never re-implements the outbox.
 */
export function SyncSnackbar({
  kind,
  onDismiss,
}: {
  kind: Exclude<SyncNoticeKind, null>;
  onDismiss: () => void;
}) {
  const { t } = useI18n();
  const { pending, conflicts, syncing, flush } = useSync();
  const pathname = usePathname() || "/";

  const Icon =
    kind === "session"
      ? LogIn
      : kind === "conflicts"
        ? TriangleAlert
        : kind === "offline"
          ? WifiOff
          : RefreshCw;

  const message =
    kind === "session"
      ? t("mobile.session")
      : kind === "conflicts"
        ? conflicts === 1
          ? t("mobile.conflictOne")
          : t("mobile.conflicts", { count: conflicts })
        : kind === "offline"
          ? t("mobile.offline")
          : kind === "queued"
            ? `${t("mobile.queued", { count: pending })} · ${t("mobile.waitingSync")}`
            : t("mobile.syncing");

  const action =
    kind === "session" ? (
      <Link
        href={`/login?next=${encodeURIComponent(pathname)}`}
        className="m3-snackbar-action flex min-h-12 shrink-0 items-center px-2 text-[13px] font-bold uppercase tracking-[0.06em]"
      >
        {t("mobile.signIn")}
      </Link>
    ) : kind === "conflicts" ? (
      <Link
        href="/more#sync"
        className="m3-snackbar-action flex min-h-12 shrink-0 items-center px-2 text-[13px] font-bold uppercase tracking-[0.06em]"
      >
        {t("mobile.review")}
      </Link>
    ) : kind === "offline" ? null : (
      <button
        type="button"
        disabled={syncing}
        onClick={() => void flush()}
        className="m3-snackbar-action flex min-h-12 shrink-0 items-center px-2 text-[13px] font-bold uppercase tracking-[0.06em] disabled:opacity-60"
      >
        {syncing ? t("common.saving") : t("common.syncNow")}
      </button>
    );

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-40 px-3 lg:hidden"
      style={{ bottom: "calc(6rem + env(safe-area-inset-bottom, 0px))" }}
    >
      <div
        role="status"
        aria-live="polite"
        aria-label={t("mobile.snackbar")}
        className="m3-snackbar m3-snackbar-in pointer-events-auto mx-auto flex max-w-md items-center gap-2 px-3 py-1.5"
      >
        <Icon
          size={17}
          strokeWidth={2}
          aria-hidden="true"
          className={
            kind === "syncing" ? "shrink-0 animate-spin motion-reduce:animate-none" : "shrink-0"
          }
        />
        <p className="min-w-0 flex-1 text-[13px] leading-snug">{message}</p>
        {action}
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t("common.close")}
          className="-mr-1 flex h-12 w-12 shrink-0 items-center justify-center rounded-full active:opacity-70"
        >
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
