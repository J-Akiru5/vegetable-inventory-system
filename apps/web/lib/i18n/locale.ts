import { isLocale, type Locale } from "./index";

/**
 * Inputs the server can see before the first paint. Kept as plain strings so
 * the resolver stays pure and testable outside a request context.
 */
export interface LocaleSignals {
  /** Value of the `vis_locale` cookie, when the browser sent one. */
  localeCookie?: string | null;
  /** Raw `Accept-Language` request header. */
  acceptLanguage?: string | null;
  /** Raw `User-Agent` request header. */
  userAgent?: string | null;
}

/** Phones get Hiligaynon; Android includes Android tablets. */
const MOBILE_USER_AGENT = /Android|iPhone|iPod|Mobile/i;

function normaliseCookie(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return decodeURIComponent(value).trim() || null;
  } catch {
    return value.trim() || null;
  }
}

/** Base language subtags, lower-cased, in header order. */
function acceptLanguages(header: string | null | undefined): string[] {
  if (!header) return [];
  return header
    .split(",")
    .map((part) => part.split(";")[0]?.trim().toLowerCase() ?? "")
    .filter(Boolean)
    .map((tag) => tag.split("-")[0] ?? "")
    .filter(Boolean);
}

/**
 * Resolves the locale before hydration, in this order:
 *
 * 1. an explicit `vis_locale` choice always wins;
 * 2. `Accept-Language` asking for Hiligaynon;
 * 3. a phone user agent (the stall phone defaults to Hiligaynon);
 * 4. `fil` / `tl` asks for Tagalog;
 * 5. English, the desktop default.
 *
 * Unknown cookie values are ignored rather than treated as a choice, so a
 * stale or hand-edited value cannot pin the app to an unsupported locale.
 */
export function resolveInitialLocale(signals: LocaleSignals = {}): Locale {
  const cookie = normaliseCookie(signals.localeCookie);
  if (isLocale(cookie)) return cookie;

  const languages = acceptLanguages(signals.acceptLanguage);
  if (languages.includes("hil")) return "hil";
  if (MOBILE_USER_AGENT.test(signals.userAgent ?? "")) return "hil";
  if (languages.includes("fil") || languages.includes("tl")) return "tl";
  return "en";
}
