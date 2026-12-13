"use client";

import { cn } from "@vis/ui";
import { Check, Globe2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/providers/language-provider";

/**
 * Compact language switcher for the phone app bar. The full-size segmented
 * control lives in More and Settings, where a thumb can reach it comfortably.
 */
export function LanguageMenu() {
  const { t, locale, setLocale, labels, locales } = useI18n();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLFieldSetElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKeyDown);
    const timer = window.setTimeout(() => {
      panelRef.current
        ?.querySelector<HTMLElement>('[aria-pressed="true"]')
        ?.focus({ preventScroll: true });
    }, 40);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(timer);
    };
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`${t("settings.language")}: ${labels[locale]}`}
        title={`${t("settings.language")}: ${labels[locale]}`}
        className="m3-state m3-ripple flex h-12 w-12 items-center justify-center rounded-full text-ink-soft"
      >
        <Globe2 size={20} strokeWidth={1.8} aria-hidden="true" />
        <span className="sr-only">{labels[locale]}</span>
      </button>

      {open ? (
        <>
          <button
            type="button"
            aria-hidden="true"
            tabIndex={-1}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default"
          />
          <fieldset
            ref={panelRef}
            className="m3-menu absolute right-0 top-full z-50 mt-1 w-60 p-1.5"
          >
            <legend className="sr-only">{t("mobile.languageTitle")}</legend>
            <p
              aria-hidden="true"
              className="px-3 pb-1 pt-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-muted"
            >
              {t("mobile.languageTitle")}
            </p>
            {locales.map((entry) => (
              <button
                key={entry}
                type="button"
                aria-pressed={locale === entry}
                onClick={() => {
                  setLocale(entry);
                  setOpen(false);
                  triggerRef.current?.focus({ preventScroll: true });
                }}
                className={cn(
                  "m3-state flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px]",
                  locale === entry ? "font-semibold text-ink" : "font-medium text-ink-soft",
                )}
              >
                <span className="flex-1">{labels[entry]}</span>
                {locale === entry ? (
                  <Check size={18} strokeWidth={2.4} className="text-leaf" aria-hidden="true" />
                ) : null}
              </button>
            ))}
          </fieldset>
        </>
      ) : null}
    </div>
  );
}
