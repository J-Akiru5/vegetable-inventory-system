"use client";

import { cn } from "@vis/ui";
import { Sparkles, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { AssistantChat } from "./assistant-chat";

function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return desktop;
}

export function AssistantDock({
  hideCompactTrigger = false,
  raiseCompactTrigger = false,
}: {
  /** Another FAB owns the compact bottom-right slot on this screen. */
  hideCompactTrigger?: boolean;
  /** The sync snackbar is showing, so lift the compact trigger above it. */
  raiseCompactTrigger?: boolean;
} = {}) {
  const { can } = useAuth();
  const { t } = useI18n();
  const pathname = usePathname() || "/";
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const desktop = useIsDesktop();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    const previous = previousFocusRef.current;
    window.setTimeout(() => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
      else triggerRef.current?.focus({ preventScroll: true });
    }, 0);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab" || desktop || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    const focusTimer = window.setTimeout(() => {
      panelRef.current
        ?.querySelector<HTMLElement>("[data-assistant-input]")
        ?.focus({ preventScroll: true });
    }, 80);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [open, close, desktop]);

  // The mobile panel behaves like a sheet; keep the page behind it still.
  useEffect(() => {
    if (!open || desktop) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open, desktop]);

  // An action should reveal the page on small screens; the desktop side panel
  // can stay open for follow-up questions.
  useEffect(() => {
    const onAction = () => {
      if (window.matchMedia("(max-width: 1023px)").matches) setOpen(false);
    };
    window.addEventListener("vis:assistant-action", onAction);
    return () => window.removeEventListener("vis:assistant-action", onAction);
  }, []);

  if (!mounted || !can("use_ai") || pathname === "/assistant") return null;

  return (
    <>
      {open ? (
        <div
          aria-hidden="true"
          onClick={close}
          className="fixed inset-0 z-40 bg-ink/45 lg:hidden"
        />
      ) : null}

      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (open) {
            close();
            return;
          }
          previousFocusRef.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setOpen(true);
        }}
        aria-label={open ? t("assistant.close") : t("assistant.open")}
        aria-expanded={open}
        aria-controls="assistant-dock-panel"
        title={open ? t("assistant.close") : t("assistant.open")}
        tabIndex={open ? -1 : undefined}
        className={cn(
          "fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-leaf text-[color:var(--btn-primary-text)] shadow-lift transition-transform hover:scale-[1.04] motion-reduce:transition-none motion-reduce:hover:scale-100",
          raiseCompactTrigger
            ? "bottom-[calc(10.5rem+env(safe-area-inset-bottom,0px))]"
            : "bottom-[calc(6rem+env(safe-area-inset-bottom,0px))]",
          "lg:bottom-6 lg:right-6",
          (hideCompactTrigger || pathname === "/receive") && "max-lg:hidden",
          open && "lg:opacity-0 lg:pointer-events-none",
        )}
      >
        <Sparkles size={23} strokeWidth={1.9} aria-hidden="true" />
        <span className="sr-only">{open ? t("assistant.close") : t("assistant.open")}</span>
      </button>

      {open ? (
        <div
          ref={panelRef}
          id="assistant-dock-panel"
          role="dialog"
          aria-modal={desktop ? undefined : true}
          aria-labelledby="assistant-dock-title"
          className={cn(
            "fixed bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] left-0 right-0 z-50 flex h-[72dvh] flex-col overflow-hidden rounded-t-2xl border border-line bg-raised text-ink shadow-lift",
            "lg:inset-y-0 lg:bottom-0 lg:left-auto lg:h-dvh lg:w-[380px] lg:rounded-none lg:rounded-l-2xl lg:border-y-0 lg:border-r-0",
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-4 py-3.5">
            <div className="min-w-0">
              <p className="font-mono text-[12px] uppercase tracking-[0.16em] text-muted">
                {t("assistant.eyebrow")}
              </p>
              <h2
                id="assistant-dock-title"
                className="mt-0.5 font-display text-lg leading-tight tracking-[-0.01em]"
              >
                {t("assistant.title")}
              </h2>
              <p className="mt-1 text-[13.5px] leading-relaxed text-ink-soft">
                {t("assistant.dockHint")}
              </p>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label={t("assistant.close")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-line text-ink-soft transition-colors hover:bg-paper"
            >
              <X size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
          <AssistantChat variant="dock" />
        </div>
      ) : null}
    </>
  );
}
