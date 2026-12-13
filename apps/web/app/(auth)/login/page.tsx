"use client";

import { ArrowLeft, ChevronsUpDown, Globe2, Leaf, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { useTheme } from "@/components/providers/theme-provider";
import { ApiError, api } from "@/lib/client/api";
import { isSafeNextPath } from "@/lib/public-paths";

export default function LoginPage() {
  const router = useRouter();
  const { adoptSession } = useAuth();
  const { t, locale, setLocale, labels, locales } = useI18n();
  const { resolved, setTheme } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await api.login({
        email: email.trim(),
        password,
      });
      adoptSession(response.session);
      const next = new URLSearchParams(window.location.search).get("next");
      const safeNext = isSafeNextPath(next) ? next : null;
      router.push(safeNext ?? response.redirectTo);
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.status === 0) setError(t("login.serverError"));
        else if (caught.code === "too_many_attempts") setError(t("login.tooMany"));
        else if (caught.status === 403) setError(caught.message);
        else setError(t("login.error"));
      } else {
        setError(t("login.serverError"));
      }
      setBusy(false);
    }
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
          <div className="ml-auto flex items-center gap-1 lg:gap-2">
            <label className="relative flex items-center">
              <Globe2
                size={15}
                className="pointer-events-none absolute left-3 text-ink-soft lg:left-2 lg:h-[13px] lg:w-[13px]"
                aria-hidden="true"
              />
              <select
                value={locale}
                onChange={(event) => setLocale(event.target.value as typeof locale)}
                aria-label={t("settings.language")}
                className="h-12 appearance-none rounded-full border border-line bg-raised pl-9 pr-8 text-[15px] font-medium text-ink focus:outline-none lg:h-8 lg:rounded lg:pl-6 lg:pr-6 lg:text-[13px] lg:text-ink-soft"
              >
                {locales.map((entry) => (
                  <option key={entry} value={entry}>
                    {labels[entry]}
                  </option>
                ))}
              </select>
              <ChevronsUpDown
                size={12}
                className="pointer-events-none absolute right-3 text-muted lg:right-2 lg:h-[10px] lg:w-[10px]"
                aria-hidden="true"
              />
            </label>
            <button
              type="button"
              onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}
              aria-label={t(resolved === "dark" ? "theme.light" : "theme.dark")}
              className="m3-state flex h-12 w-12 items-center justify-center rounded-full border border-line bg-raised text-ink-soft hover:text-ink lg:h-8 lg:w-8 lg:rounded"
            >
              {resolved === "dark" ? <Sun size={18} /> : <Moon size={18} />}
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
                htmlFor="email"
                className="mb-1.5 block font-mono text-[12px] uppercase tracking-[0.16em] text-ink-soft"
              >
                {t("login.email")}
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-11 w-full rounded border border-line-strong bg-raised px-3 text-sm text-ink outline-none transition focus:border-leaf"
                placeholder={t("login.emailPlaceholder")}
              />
            </div>
            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block font-mono text-[12px] uppercase tracking-[0.16em] text-ink-soft"
              >
                {t("login.password")}
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={72}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-11 w-full rounded border border-line-strong bg-raised px-3 text-sm text-ink outline-none transition focus:border-leaf"
                placeholder="••••••••"
              />
            </div>
            {error ? (
              <p role="alert" className="text-sm text-beet">
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={busy || !email.trim() || !password}
              className="flex h-12 w-full items-center justify-center rounded bg-leaf px-4 text-sm font-semibold text-[color:var(--btn-primary-text)] transition hover:bg-[color:var(--btn-primary-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? t("login.busy") : t("login.submit")}
            </button>
          </form>

          <div className="mt-7 border-t border-line pt-4">
            <p className="border border-line bg-raised px-3 py-2 text-[13px] leading-relaxed text-ink-soft">
              {t("login.passwordNote")}
            </p>
            <p className="mt-3 font-mono text-[11.5px] leading-relaxed text-muted">
              {t("login.offlineNote")}
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
