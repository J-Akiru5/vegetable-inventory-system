"use client";

import { cn } from "@vis/ui";
import { ChevronsUpDown, Globe2, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { useTheme } from "@/components/providers/theme-provider";

/**
 * Header controls shared by the desktop chrome and the compact Material app
 * bar. `size="compact"` is the incumbent desktop treatment; `size="touch"`
 * meets the 48px Android target.
 */
export function ThemeButton({
  dark = false,
  size = "compact",
}: {
  dark?: boolean;
  size?: "compact" | "touch";
}) {
  const { resolved, setTheme } = useTheme();
  const { t } = useI18n();
  const next = resolved === "dark" ? "light" : "dark";
  const label = t(next === "dark" ? "theme.dark" : "theme.light");
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={label}
      title={label}
      data-assistant-target="theme-toggle"
      className={cn(
        "m3-state flex items-center justify-center transition-colors",
        size === "touch"
          ? "m3-ripple h-12 w-12 rounded-full text-ink-soft"
          : cn(
              "h-7 w-7 rounded border",
              dark
                ? "border-on-dark/15 text-on-dark/80 hover:bg-on-dark/10 hover:text-on-dark"
                : "border-line bg-raised text-ink-soft hover:border-ink/25 hover:text-ink",
            ),
      )}
    >
      {resolved === "dark" ? (
        <Sun size={size === "touch" ? 20 : 14} strokeWidth={1.8} aria-hidden="true" />
      ) : (
        <Moon size={size === "touch" ? 20 : 14} strokeWidth={1.8} aria-hidden="true" />
      )}
    </button>
  );
}

export function LanguageSelect({ dark = false }: { dark?: boolean }) {
  const { locale, setLocale, labels, locales } = useI18n();
  return (
    <label className="relative flex items-center">
      <Globe2
        size={13}
        strokeWidth={1.8}
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute left-2",
          dark ? "text-on-dark/75" : "text-ink-soft",
        )}
      />
      <select
        value={locale}
        onChange={(event) => setLocale(event.target.value as typeof locale)}
        aria-label="Language"
        className={cn(
          "h-7 appearance-none rounded border pl-6 pr-5 text-[13px] font-medium focus:outline-none",
          dark
            ? "border-on-dark/15 bg-transparent text-on-dark/75 hover:bg-on-dark/10"
            : "border-line bg-raised text-ink-soft hover:border-ink/25",
        )}
      >
        {locales.map((entry) => (
          <option key={entry} value={entry} className="bg-raised text-ink">
            {labels[entry]}
          </option>
        ))}
      </select>
      <ChevronsUpDown
        size={10}
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute right-1.5",
          dark ? "text-on-dark/80" : "text-muted",
        )}
      />
    </label>
  );
}

export function UserAvatar({ size = "compact" }: { size?: "compact" | "touch" }) {
  const { session } = useAuth();
  const initial = session?.user.name?.trim().charAt(0).toUpperCase() || "A";
  return (
    <Link
      href="/settings"
      data-assistant-target="nav-settings"
      aria-label={session?.user.name ?? "Settings and account"}
      className={cn(
        "m3-state flex items-center justify-center rounded-full",
        size === "touch" ? "m3-ripple h-12 w-12" : "h-8 w-8",
      )}
    >
      <span
        className={cn(
          "flex items-center justify-center rounded-full border border-line bg-raised font-mono font-medium text-leaf",
          size === "touch" ? "h-8 w-8 text-[13px]" : "h-full w-full text-[13px]",
        )}
        aria-hidden="true"
      >
        {initial}
      </span>
    </Link>
  );
}
