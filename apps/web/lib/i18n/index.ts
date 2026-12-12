import { en, type MessageKey } from "./en";
import { hil } from "./hil";
import { tl } from "./tl";

export type Locale = "en" | "tl" | "hil";

export const LOCALES: Locale[] = ["en", "tl", "hil"];

export const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
  tl: "Tagalog",
  hil: "Hiligaynon",
};

const OVERLAYS: Record<Locale, Partial<Record<MessageKey, string>>> = { en, tl, hil };

export function isLocale(value: string | undefined | null): value is Locale {
  return value === "en" || value === "tl" || value === "hil";
}

export function translate(
  locale: Locale,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  const template = OVERLAYS[locale]?.[key] ?? en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_match, name: string) =>
    vars[name] === undefined ? `{${name}}` : String(vars[name]),
  );
}

const CATEGORY_KEYS: Record<string, MessageKey> = {
  "Leafy greens": "category.leafy",
  "Fruit vegetables": "category.fruit",
  "Roots & bulbs": "category.roots",
  Aromatics: "category.aromatics",
  "Test category": "category.other",
};

export function translateCategory(locale: Locale, category: string): string {
  const key = CATEGORY_KEYS[category];
  return key ? translate(locale, key) : category;
}

export type { MessageKey };
