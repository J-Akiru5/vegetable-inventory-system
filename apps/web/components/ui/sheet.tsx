"use client";

import { cn } from "@vis/ui";
import { gsap } from "gsap";
import { X } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/components/providers/language-provider";
import { usePrefersReducedMotion } from "./motion";

/**
 * Bottom sheet on mobile, right-side panel on desktop.
 * Entrance/exit is GSAP-driven and skipped under prefers-reduced-motion.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "md" | "lg";
}) {
  const { t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setMounted(true);
  }, []);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    const panel = panelRef.current;
    const backdrop = backdropRef.current;
    if (!panel || !backdrop || reduced) {
      onCloseRef.current();
      return;
    }
    gsap.to(panel, { opacity: 0, y: 16, duration: 0.18, ease: "power2.out" });
    gsap.to(backdrop, {
      opacity: 0,
      duration: 0.14,
      ease: "power2.out",
      onComplete: () => onCloseRef.current(),
    });
  }, [reduced]);

  useEffect(() => {
    if (!open || !mounted) return;
    closingRef.current = false;
    const panel = panelRef.current;
    const backdrop = backdropRef.current;
    if (!panel || !backdrop) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (reduced) {
      gsap.set(panel, { opacity: 1, y: 0 });
      gsap.set(backdrop, { opacity: 1 });
    } else {
      gsap.fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.16, ease: "power2.out" });
      gsap.fromTo(
        panel,
        { opacity: 0, y: 24 },
        { opacity: 1, y: 0, duration: 0.22, ease: "power2.out" },
      );
    }

    const focusTimer = window.setTimeout(() => {
      const target = panel.querySelector<HTMLElement>(
        "[data-autofocus], input:not([type=hidden]), select, textarea",
      );
      (target ?? panel).focus({ preventScroll: true });
    }, 60);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(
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
    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, [open, mounted, reduced, requestClose]);

  if (!mounted || !open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex lg:justify-end">
      <div
        ref={backdropRef}
        aria-hidden="true"
        onClick={requestClose}
        className="absolute inset-0 bg-[color:var(--m3-scrim)]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        tabIndex={-1}
        className={cn(
          "relative mt-auto flex max-h-[92dvh] w-full flex-col rounded-t-[24px] border border-[color:var(--m3-outline-variant)] bg-[color:var(--m3-surface-2)] text-ink outline-none",
          "sm:mx-auto sm:max-w-xl lg:mx-0 lg:max-w-none",
          "lg:mt-0 lg:h-full lg:max-h-none lg:w-[420px] lg:rounded-none lg:rounded-l-2xl lg:border-line lg:border-y-0 lg:border-r-0 lg:bg-raised",
          size === "lg" && "lg:w-[520px]",
        )}
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line-strong/60 lg:hidden"
        />
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id="sheet-title" className="font-display text-xl leading-tight tracking-[-0.01em]">
              {title}
            </h2>
            {description ? <p className="mt-1 text-[15px] text-ink-soft">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label={t("common.close")}
            className="m3-state -mr-1 flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ink-soft lg:m-0 lg:h-8 lg:w-8 lg:rounded lg:border lg:border-line lg:hover:bg-paper"
          >
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="border-t border-line bg-[color:var(--m3-surface-2)] px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:bg-raised lg:pb-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
