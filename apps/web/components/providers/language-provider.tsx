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
import { setFormatLocale } from "@/lib/client/format";
import {
  isLocale,
  LOCALE_LABELS,
  LOCALES,
  type Locale,
  type MessageKey,
  translate,
  translateCategory,
} from "@/lib/i18n";

interface LanguageContextValue {
  locale: Locale;
  label: string;
  locales: Locale[];
  labels: Record<Locale, string>;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  category: (value: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function writeCookie(name: string, value: string): void {
  // biome-ignore lint/suspicious/noDocumentCookie: a first-party preference cookie keeps SSR language in sync.
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
}

export function LanguageProvider({
  initialLocale = "en",
  hasSavedLocale = true,
  children,
}: {
  initialLocale?: Locale;
  /** True when the server already found an explicit `vis_locale` cookie. */
  hasSavedLocale?: boolean;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    setFormatLocale(initialLocale);
    return initialLocale;
  });

  const setLocale = useCallback((next: Locale) => {
    if (!isLocale(next)) return;
    setFormatLocale(next);
    setLocaleState(next);
    document.documentElement.lang = next === "tl" ? "fil" : next;
    writeCookie("vis_locale", next);
    try {
      window.localStorage.setItem("vis-locale", next);
    } catch {
      // Storage may be blocked; the cookie still persists the choice.
    }
  }, []);

  // The cookie is the server-visible copy. When it was cleared but the browser
  // still holds an explicit choice in localStorage, that choice still wins and
  // the cookie is restored so the next server render agrees.
  useEffect(() => {
    if (hasSavedLocale) return;
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem("vis-locale");
    } catch {
      stored = null;
    }
    if (!isLocale(stored) || stored === initialLocale) return;
    setLocale(stored);
  }, [hasSavedLocale, initialLocale, setLocale]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      locale,
      label: LOCALE_LABELS[locale],
      locales: LOCALES,
      labels: LOCALE_LABELS,
      setLocale,
      t: (key, vars) => translate(locale, key, vars),
      category: (category) => translateCategory(locale, category),
    }),
    [locale, setLocale],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useI18n(): LanguageContextValue {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("useI18n must be used inside LanguageProvider");
  return value;
}
