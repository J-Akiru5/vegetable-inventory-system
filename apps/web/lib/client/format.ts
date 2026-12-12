// Display formatting. Quantities and money stay integers in storage.
// Every function here is display-only integer math: no float arithmetic on stock or value.

import type { Unit } from "./types";

export type FormatLocale = "en" | "tl" | "hil";

let formatLocale: FormatLocale = "en";

export function setFormatLocale(locale: FormatLocale): void {
  formatLocale = locale;
}

function dateLocaleTag(): string {
  if (formatLocale === "tl") return "fil-PH";
  if (formatLocale === "hil") return "en-PH";
  return "en-PH";
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  PHP: "\u20b1",
  USD: "$",
  EUR: "\u20ac",
  GBP: "\u00a3",
  JPY: "\u00a5",
  INR: "\u20b9",
  IDR: "Rp",
  MYR: "RM",
  THB: "\u0e3f",
  VND: "\u20ab",
  AUD: "A$",
  CAD: "C$",
};

export function currencySymbol(currency: string | undefined): string {
  const code = (currency ?? "PHP").toUpperCase();
  const symbol = CURRENCY_SYMBOLS[code];
  return symbol ?? `${code} `;
}

function groupThousands(value: number): string {
  // Integer grouping without Intl surprises across runtimes.
  const digits = String(value);
  let out = "";
  for (let i = 0; i < digits.length; i += 1) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ",";
    out += digits[i];
  }
  return out;
}

/** 123450 centavos -> "₱1,234.50" (or "₱1,234" when whole). */
export function formatMoney(centavos: number, currency = "PHP"): string {
  const safe = Number.isFinite(centavos) ? Math.round(centavos) : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const whole = Math.trunc(abs / 100);
  const cents = abs % 100;
  const body =
    cents === 0
      ? groupThousands(whole)
      : `${groupThousands(whole)}.${String(cents).padStart(2, "0")}`;
  return `${negative ? "\u2212" : ""}${currencySymbol(currency)}${body}`;
}

const UNIT_LABELS: Record<FormatLocale, Record<Unit, [singular: string, plural: string]>> = {
  en: {
    kg: ["kg", "kg"],
    g: ["g", "g"],
    piece: ["pc", "pcs"],
    crate: ["crate", "crates"],
    bunch: ["bunch", "bunches"],
  },
  tl: {
    kg: ["kg", "kg"],
    g: ["g", "g"],
    piece: ["piraso", "piraso"],
    crate: ["crate", "crate"],
    bunch: ["bigkis", "bigkis"],
  },
  hil: {
    kg: ["kg", "kg"],
    g: ["g", "g"],
    piece: ["piraso", "piraso"],
    crate: ["crate", "crate"],
    bunch: ["bugkos", "bugkos"],
  },
};

export function unitLabel(unit: Unit, quantityMilli = 1000): string {
  const labels = UNIT_LABELS[formatLocale] ?? UNIT_LABELS.en;
  const [singular, plural] = labels[unit] ?? [unit, unit];
  return Math.abs(quantityMilli) === 1000 ? singular : plural;
}

/** 2400 milli-kg -> "2.4 kg". Trims trailing zeros; integer math only. */
export function formatQty(milli: number, unit: Unit, opts: { withUnit?: boolean } = {}): string {
  const safe = Number.isFinite(milli) ? Math.round(milli) : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const whole = Math.trunc(abs / 1000);
  const frac = abs % 1000;
  let fracText = "";
  if (frac > 0) fracText = `.${String(frac).padStart(3, "0").replace(/0+$/, "")}`;
  const label = unitLabel(unit, abs);
  const core = `${negative ? "\u2212" : ""}${groupThousands(whole)}${fracText}`;
  return opts.withUnit === false ? core : `${core} ${label}`;
}

/** Signed movement quantity: "+2.4 kg", "−0.8 kg". */
export function formatSignedQty(milli: number, unit: Unit): string {
  if (milli > 0) return `+${formatQty(milli, unit)}`;
  return formatQty(milli, unit);
}

/** "2.4" -> 2400. Returns null for invalid or negative input. String math, no parseFloat. */
export function parseDecimalToMilli(input: string): number | null {
  const text = input.trim().replace(/,/g, "");
  if (!/^\d*(\.\d{0,3})?$/.test(text) || text === "" || text === ".") return null;
  const [wholePart, fracPart = ""] = text.split(".");
  const whole = wholePart === "" ? 0 : Number.parseInt(wholePart, 10);
  const frac = fracPart === "" ? 0 : Number.parseInt(fracPart.padEnd(3, "0"), 10);
  if (!Number.isFinite(whole) || !Number.isFinite(frac)) return null;
  return whole * 1000 + frac;
}

/** "12.50" -> 1250 centavos. Returns null for invalid input. */
export function parseMoneyToCentavos(input: string): number | null {
  const text = input.trim().replace(/,/g, "");
  if (!/^\d*(\.\d{0,2})?$/.test(text) || text === "" || text === ".") return null;
  const [wholePart, centsPart = ""] = text.split(".");
  const whole = wholePart === "" ? 0 : Number.parseInt(wholePart, 10);
  const cents = centsPart === "" ? 0 : Number.parseInt(centsPart.padEnd(2, "0"), 10);
  if (!Number.isFinite(whole) || !Number.isFinite(cents)) return null;
  return whole * 100 + cents;
}

/** 1250 centavos -> "12.50" for an input value. */
export function centavosToInput(centavos: number): string {
  const safe = Math.max(0, Math.round(centavos));
  const whole = Math.trunc(safe / 100);
  const cents = safe % 100;
  return `${whole}.${String(cents).padStart(2, "0")}`;
}

/** 2400 -> "2.4" for an input value. */
export function milliToInput(milli: number): string {
  const safe = Math.max(0, Math.round(milli));
  const whole = Math.trunc(safe / 1000);
  const frac = safe % 1000;
  if (frac === 0) return String(whole);
  return `${whole}.${String(frac).padStart(3, "0").replace(/0+$/, "")}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function asDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value: string | Date | null | undefined): string {
  const date = asDate(value);
  if (!date) return "\u2014";
  return date.toLocaleDateString(dateLocaleTag(), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDateShort(value: string | Date | null | undefined): string {
  const date = asDate(value);
  if (!date) return "\u2014";
  return date.toLocaleDateString(dateLocaleTag(), { day: "numeric", month: "short" });
}

export function formatTime(value: string | Date | null | undefined): string {
  const date = asDate(value);
  if (!date) return "\u2014";
  return date.toLocaleTimeString(dateLocaleTag(), { hour: "2-digit", minute: "2-digit" });
}

export function formatDateTime(value: string | Date | null | undefined): string {
  const date = asDate(value);
  if (!date) return "\u2014";
  return `${formatDateShort(date)} \u00b7 ${formatTime(date)}`;
}

export function localTodayLabel(now = new Date()): string {
  return now.toLocaleDateString(dateLocaleTag(), {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Whole days from now until the given ISO date. Negative means already past. */
export function daysUntil(
  value: string | Date | null | undefined,
  now = new Date(),
): number | null {
  const date = asDate(value);
  if (!date) return null;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return Math.round((startOfTarget - startOfToday) / DAY_MS);
}

export function expiryLabel(value: string | Date | null | undefined, now = new Date()): string {
  const days = daysUntil(value, now);
  if (days === null) {
    return formatLocale === "tl"
      ? "Walang expiry"
      : formatLocale === "hil"
        ? "Wala expiry"
        : "No expiry";
  }
  if (formatLocale === "tl") {
    if (days < -1) return `Nag-expire ${Math.abs(days)} araw na ang nakalipas`;
    if (days === -1) return "Nag-expire kahapon";
    if (days === 0) return "Mag-e-expire ngayon";
    if (days === 1) return "Mag-e-expire bukas";
    if (days <= 30) return `Mag-e-expire sa ${days} araw`;
    return `Mag-e-expire sa ${formatDate(value)}`;
  }
  if (formatLocale === "hil") {
    if (days < -1) return `Nag-expire ${Math.abs(days)} ka adlaw na`;
    if (days === -1) return "Nag-expire kahapon";
    if (days === 0) return "Mag-expire subong";
    if (days === 1) return "Mag-expire buas";
    if (days <= 30) return `Mag-expire sa ${days} ka adlaw`;
    return `Mag-expire sa ${formatDate(value)}`;
  }
  if (days < -1) return `Expired ${Math.abs(days)} days ago`;
  if (days === -1) return "Expired yesterday";
  if (days === 0) return "Expires today";
  if (days === 1) return "Expires tomorrow";
  if (days <= 30) return `Expires in ${days} days`;
  return `Expires ${formatDate(value)}`;
}

export function relativeTime(timestamp: number | null | undefined, now = Date.now()): string {
  const notYet =
    formatLocale === "tl" ? "hindi pa" : formatLocale === "hil" ? "wala pa" : "not yet";
  if (!timestamp) return notYet;
  const seconds = Math.round((now - timestamp) / 1000);
  if (seconds < 10) {
    return formatLocale === "tl"
      ? "ngayon lang"
      : formatLocale === "hil"
        ? "subong lang"
        : "just now";
  }
  if (seconds < 60) {
    return formatLocale === "tl"
      ? `${seconds}s ang nakalipas`
      : formatLocale === "hil"
        ? `${seconds}s ang nagligad`
        : `${seconds}s ago`;
  }
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) {
    return formatLocale === "tl"
      ? `${minutes}m ang nakalipas`
      : formatLocale === "hil"
        ? `${minutes}m ang nagligad`
        : `${minutes}m ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return formatLocale === "tl"
      ? `${hours}o ang nakalipas`
      : formatLocale === "hil"
        ? `${hours}o ang nagligad`
        : `${hours}h ago`;
  }
  const days = Math.round(hours / 24);
  return formatLocale === "tl"
    ? `${days}a ang nakalipas`
    : formatLocale === "hil"
      ? `${days}a ang nagligad`
      : `${days}d ago`;
}

export function todayInputValue(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysInput(days: number, from = new Date()): string {
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
  return todayInputValue(date);
}

/** Local date input value -> ISO string at local noon (stable across timezones). */
export function dateInputToIso(value: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [y, m, d] = value.split("-").map((part) => Number.parseInt(part, 10));
  const date = new Date(y, m - 1, d, 12, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}
