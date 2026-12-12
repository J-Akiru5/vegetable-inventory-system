"use client";

import { ArrowLeft, ChevronsUpDown, Globe2, Leaf, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { useTheme } from "@/components/providers/theme-provider";
import { ApiError, api } from "@/lib/client/api";
import { isSafeNextPath } from "@/lib/public-paths";

const DEMO_ACCOUNTS = [
  { labelKey: "login.demoOwner", username: "admin", pin: "2468" },
  { labelKey: "login.demoSuper", username: "superadmin", pin: "9999" },
  { labelKey: "login.demoOther", username: "manager", pin: "7531" },
] as const;

export default function LoginPage() {
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === "true";
  const router = useRouter();
  const { adoptSession } = useAuth();
  const { t, locale, setLocale, labels, locales } = useI18n();
  const { resolved, setTheme } = useTheme();
  const pinRef = useRef<HTMLInputElement>(null);
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    pinRef.current?.focus();
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await api.login({
        username: username.trim() || undefined,
        pin,
      });
      adoptSession(response.session);
      const next = new URLSearchParams(window.location.search).get("next");
      const safeNext = isSafeNextPath(next) ? next : null;
      router.push(safeNext ?? response.redirectTo);
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.status === 0) setError(t("login.serverError"));
        else if (caught.code === "ambiguous_login") setError(t("login.ambiguous"));
        else setError(t("login.error"));
      } else {
        setError(t("login.serverError"));
      }
      setBusy(false);
    }
  }

  function fillDemo(account: (typeof DEMO_ACCOUNTS)[number]) {
    setUsername(account.username);
    setPin(account.pin);
    setError("");
    pinRef.current?.focus();
  }

  return (
    <main className="min-h-dvh bg-paper lg:grid lg:grid-cols-[1.15fr_1fr]">
      <section className="relative hidden overflow-hidden bg-leaf-deep px-12 py-10 text-on-dark lg:flex lg:flex-col lg:justify-between">
        <div className="paper-grid absolute inset-0 opacity-20" aria-hidden="true" />
        <div className="relative flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-celery text-leaf-deep">
            <Leaf size={18} strokeWidth={1.8} />
          </span>
          <div>
            <div className="font-display text-lg leading-none">Vegetable Inventory</div>
            <div className="mt-1 font-mono text-[12px] uppercase tracking-[0.18em] text-on-dark/75">
              {t("app.tagline")} · v0.2.0
            </div>
          </div>
        </div>

        <div className="relative max-w-lg">
          <p className="font-mono text-[13px] uppercase tracking-[0.22em] text-celery">
            {t("login.market")}
          </p>
          <h1 className="mt-4 font-display text-5xl leading-[1.04] tracking-[-0.02em]">
            {t("login.heroTitle1")}
            <br />
            {t("login.heroTitle2")}
          </h1>
          <p className="mt-5 max-w-sm text-[17px] leading-relaxed text-on-dark/80">
            {t("login.heroBody")}
          </p>
        </div>

        <div className="relative grid grid-cols-3 gap-4 border-t border-on-dark/15 pt-5 font-mono text-[12px] uppercase tracking-[0.14em] text-on-dark/80">
          <span>{t("login.feature1")}</span>
          <span>{t("login.feature2")}</span>
          <span>{t("login.feature3")}</span>
        </div>
      </section>

      <section className="flex min-h-dvh flex-col px-6 py-8 sm:px-10 lg:justify-center lg:px-16">
        <div className="mb-8 flex items-center justify-between gap-3 lg:mb-12">
          <div className="flex items-center gap-2.5 lg:hidden">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-leaf text-celery">
              <Leaf size={16} strokeWidth={1.8} />
            </span>
            <div className="font-display text-base">Vegetable Inventory</div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <label className="relative flex items-center">
              <Globe2
                size={13}
                className="pointer-events-none absolute left-2 text-ink-soft"
                aria-hidden="true"
              />
              <select
                value={locale}
                onChange={(event) => setLocale(event.target.value as typeof locale)}
                aria-label={t("settings.language")}
                className="h-8 appearance-none rounded border border-line bg-raised pl-6 pr-6 text-[13px] font-medium text-ink-soft focus:outline-none"
              >
                {locales.map((entry) => (
                  <option key={entry} value={entry}>
                    {labels[entry]}
                  </option>
                ))}
              </select>
              <ChevronsUpDown
                size={10}
                className="pointer-events-none absolute right-2 text-muted"
                aria-hidden="true"
              />
            </label>
            <button
              type="button"
              onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}
              aria-label={t(resolved === "dark" ? "theme.light" : "theme.dark")}
              className="flex h-8 w-8 items-center justify-center rounded border border-line bg-raised text-ink-soft hover:text-ink"
            >
              {resolved === "dark" ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        </div>

        <div className="w-full max-w-sm">
          <p className="font-mono text-[12px] uppercase tracking-[0.2em] text-ink-soft">
            {t("login.eyebrow")}
          </p>
          <h1 className="sr-only lg:hidden">{t("login.title")}</h1>
          <h2 className="mt-3 font-display text-3xl tracking-[-0.02em]">{t("login.title")}</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">{t("login.subtitle")}</p>
          <Link
            href="/welcome"
            aria-label={t("login.whatIsThisLabel")}
            className="mt-3 inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft underline-offset-4 transition-colors hover:text-ink hover:underline"
          >
            <ArrowLeft size={12} aria-hidden="true" />
            {t("login.whatIsThis")}
          </Link>

          <form onSubmit={submit} className="mt-7 space-y-4">
            <div>
              <label
                htmlFor="username"
                className="mb-1.5 block font-mono text-[12px] uppercase tracking-[0.16em] text-ink-soft"
              >
                {t("login.username")}
              </label>
              <input
                id="username"
                name="username"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="h-11 w-full rounded border border-line-strong bg-raised px-3 text-sm text-ink outline-none transition focus:border-leaf"
                placeholder={t("login.usernamePlaceholder")}
              />
            </div>
            <div>
              <label
                htmlFor="pin"
                className="mb-1.5 block font-mono text-[12px] uppercase tracking-[0.16em] text-ink-soft"
              >
                {t("login.pin")}
              </label>
              <input
                ref={pinRef}
                id="pin"
                name="pin"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
                className="h-14 w-full rounded border border-line-strong bg-raised px-4 font-mono text-2xl tracking-[0.35em] text-ink shadow-sm outline-none transition focus:border-leaf"
                placeholder="••••"
              />
            </div>
            {error ? (
              <p role="alert" className="text-sm text-beet">
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={busy || pin.length < 4}
              className="flex h-12 w-full items-center justify-center rounded bg-leaf px-4 text-sm font-semibold text-[color:var(--btn-primary-text)] transition hover:bg-[color:var(--btn-primary-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? t("login.busy") : t("login.submit")}
            </button>
          </form>

          <div className="mt-7 border-t border-line pt-4">
            {demoMode ? (
              <>
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
                  {t("login.demo")}
                </p>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {DEMO_ACCOUNTS.map((account) => (
                    <button
                      key={account.username}
                      type="button"
                      onClick={() => fillDemo(account)}
                      className="rounded border border-line bg-raised px-2 py-2 text-left text-[12.5px] leading-tight text-ink-soft transition hover:border-leaf/40 hover:text-ink"
                    >
                      <span className="block font-semibold text-ink">{t(account.labelKey)}</span>
                      <span className="mt-0.5 block font-mono text-[11.5px] text-muted">
                        {account.username} · {account.pin}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="border border-line bg-raised px-3 py-2 text-[13px] leading-relaxed text-ink-soft">
                Demo credentials are disabled. Use the account and PIN configured for this
                installation.
              </p>
            )}
            <p className="mt-3 font-mono text-[11.5px] leading-relaxed text-muted">
              {t("login.offlineNote")}
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
