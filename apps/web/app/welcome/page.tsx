import {
  ArrowDownToLine,
  ArrowRight,
  Building2,
  Check,
  Clock3,
  Leaf,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { isLocale, type MessageKey, translate } from "@/lib/i18n";

const FALLBACK_SITE_URL = "http://localhost:3100";

function siteUrl(): URL {
  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL ?? FALLBACK_SITE_URL);
  } catch {
    return new URL(FALLBACK_SITE_URL);
  }
}

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: "A local-first market ledger",
  description:
    "Vegetable Inventory is a local-first ledger for a small vegetable stall: receive stock, track expiry, record spoilage, reorder and keep counting offline. No cloud account required.",
  alternates: { canonical: "/welcome" },
  openGraph: {
    type: "website",
    locale: "en_PH",
    url: "/welcome",
    siteName: "Vegetable Inventory",
    title: "Vegetable Inventory — a local-first market ledger",
    description:
      "Know what the shelf holds, what it is worth and what spoils first. Receive stock, track lots, reorder and keep counting offline.",
    images: [
      {
        url: "/landing/ledger-dashboard.png",
        width: 1440,
        height: 1262,
        alt: "The Vegetable Inventory dashboard showing inventory value, low stock, expiring lots and recent movements.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Vegetable Inventory — a local-first market ledger",
    description:
      "Know what the shelf holds, what it is worth and what spoils first. Local-first, one small stall at a time.",
    images: ["/landing/ledger-dashboard.png"],
  },
  robots: { index: true, follow: true },
};

export default async function WelcomePage() {
  const cookieStore = await cookies();
  const storedLocale = cookieStore.get("vis_locale")?.value;
  const locale = isLocale(storedLocale) ? storedLocale : "en";
  const t = (key: MessageKey) => translate(locale, key);

  const answers = [
    { title: t("landing.index.stock"), body: t("landing.index.stockBody") },
    { title: t("landing.index.value"), body: t("landing.index.valueBody") },
    { title: t("landing.index.age"), body: t("landing.index.ageBody") },
    { title: t("landing.index.buy"), body: t("landing.index.buyBody") },
  ];

  const jobs = [
    {
      icon: ArrowDownToLine,
      title: t("landing.job1.title"),
      body: t("landing.job1.body"),
    },
    { icon: Clock3, title: t("landing.job2.title"), body: t("landing.job2.body") },
    { icon: WifiOff, title: t("landing.job3.title"), body: t("landing.job3.body") },
  ];

  const stallItems = [
    {
      icon: Building2,
      title: t("landing.stall.org.title"),
      body: t("landing.stall.org.body"),
    },
    {
      icon: ShieldCheck,
      title: t("landing.stall.roles.title"),
      body: t("landing.stall.roles.body"),
    },
    {
      icon: Sparkles,
      title: t("landing.stall.assistant.title"),
      body: t("landing.stall.assistant.body"),
    },
  ];

  const phonePoints = [
    t("landing.phone.point1"),
    t("landing.phone.point2"),
    t("landing.phone.point3"),
  ];

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-leaf focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[color:var(--btn-primary-text)]"
      >
        {t("landing.skip")}
      </a>

      <header className="border-b border-line">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 px-5 py-3.5 sm:px-8 lg:px-12">
          <Link href="/" className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-celery text-leaf-deep">
              <Leaf size={18} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate font-display text-[15px] leading-none tracking-[-0.01em] sm:text-[16px]">
                {t("app.name")}
              </span>
              <span className="mt-1 hidden font-mono text-[11px] uppercase tracking-[0.16em] text-muted sm:block">
                {t("landing.footer.tagline")}
              </span>
            </span>
          </Link>

          <nav
            aria-label={t("landing.nav.label")}
            className="hidden items-center gap-6 text-[14px] font-medium text-ink-soft lg:flex"
          >
            <a href="#work" className="transition-colors hover:text-ink">
              {t("landing.nav.work")}
            </a>
            <a href="#stall" className="transition-colors hover:text-ink">
              {t("landing.nav.stall")}
            </a>
            <a href="#phone" className="transition-colors hover:text-ink">
              {t("landing.nav.phone")}
            </a>
          </nav>

          <Link
            href="/login"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded bg-leaf px-3 text-[14px] font-semibold text-[color:var(--btn-primary-text)] transition-colors hover:bg-[color:var(--btn-primary-hover)] sm:h-10 sm:px-4"
          >
            {t("landing.cta.open")}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="min-h-dvh overflow-x-clip bg-paper text-ink focus:outline-none"
      >
        <section
          aria-labelledby="hero-title"
          className="relative overflow-hidden border-b border-line"
        >
          <div
            className="paper-grid pointer-events-none absolute inset-0 opacity-40"
            aria-hidden="true"
          />
          <div className="relative mx-auto grid max-w-[1280px] gap-10 px-5 py-12 sm:px-8 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:gap-14 lg:px-12 lg:py-20">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-mono text-[12px] uppercase tracking-[0.2em] text-ink-soft">
                <span
                  className="inline-block h-2 w-2 bg-celery ring-1 ring-leaf/30"
                  aria-hidden="true"
                />
                {t("landing.hero.eyebrow")}
              </p>
              <h1
                id="hero-title"
                className="mt-5 text-balance font-display text-[clamp(40px,6.5vw,64px)] leading-[0.98] tracking-[-0.04em]"
              >
                <span className="block">{t("landing.hero.title1")} </span>
                <span className="block text-leaf">{t("landing.hero.title2")}</span>
              </h1>
              <p className="mt-5 max-w-[56ch] text-[17px] leading-[1.7] text-ink-soft sm:text-base">
                {t("landing.hero.body")}
              </p>

              <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <Link
                  href="/login"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded bg-leaf px-5 text-sm font-semibold text-[color:var(--btn-primary-text)] transition-colors hover:bg-[color:var(--btn-primary-hover)]"
                >
                  {t("landing.cta.open")}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <a
                  href="#work"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded border border-line bg-raised px-4 text-sm font-medium text-ink transition-colors hover:border-leaf/50"
                >
                  {t("landing.cta.see")}
                </a>
              </div>

              <p className="mt-6 flex max-w-[54ch] items-start gap-2 border-t border-line pt-4 font-mono text-[12px] leading-relaxed text-muted">
                <span
                  className="mt-1 inline-block h-1.5 w-1.5 shrink-0 bg-celery"
                  aria-hidden="true"
                />
                {t("landing.hero.note")}
              </p>
            </div>

            <figure className="min-w-0">
              <div className="border border-line bg-raised p-2 shadow-lift sm:p-3">
                <div className="flex items-center justify-between gap-2 border-b border-line px-1 pb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
                  <span className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
                    <span className="h-1.5 w-1.5 rounded-full bg-line" />
                    <span className="h-1.5 w-1.5 rounded-full bg-line" />
                    <span className="h-1.5 w-1.5 rounded-full bg-line" />
                  </span>
                  <span className="truncate text-ink-soft">{t("landing.hero.frame")}</span>
                  <span className="flex shrink-0 items-center gap-1 text-leaf">
                    <span className="h-1.5 w-1.5 rounded-full bg-celery" aria-hidden="true" />
                    {t("landing.hero.synced")}
                  </span>
                </div>
                <img
                  src="/landing/ledger-dashboard.png"
                  alt={t("landing.hero.alt")}
                  width={1440}
                  height={1262}
                  loading="eager"
                  decoding="async"
                  className="mt-2 block h-auto w-full border border-line"
                />
              </div>
              <figcaption className="mt-3 flex items-start gap-2 font-mono text-[12px] leading-relaxed text-muted">
                <span aria-hidden="true" className="shrink-0 text-ink-soft">
                  {t("landing.hero.figure")}
                </span>
                <span>{t("landing.hero.caption")}</span>
              </figcaption>
            </figure>
          </div>
        </section>

        <section
          id="answers"
          aria-labelledby="answers-title"
          className="border-b border-line bg-raised"
        >
          <div className="mx-auto max-w-[1280px] px-5 py-10 sm:px-8 lg:px-12 lg:py-12">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2
                id="answers-title"
                className="max-w-[30ch] font-display text-2xl leading-tight tracking-[-0.02em] sm:text-3xl"
              >
                {t("landing.index.title")}
              </h2>
              <span
                aria-hidden="true"
                className="font-mono text-[12px] tracking-[0.18em] text-muted"
              >
                {t("landing.index.range")}
              </span>
            </div>

            <ol className="mt-6 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-4">
              {answers.map((answer, index) => (
                <li key={answer.title} className="border-t border-line py-3">
                  <span
                    aria-hidden="true"
                    className="font-mono text-[12px] tracking-[0.16em] text-muted"
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-1 font-display text-lg leading-tight">{answer.title}</h3>
                  <p className="mt-1 text-[14.5px] leading-relaxed text-ink-soft">{answer.body}</p>
                </li>
              ))}
            </ol>

            <p className="mt-5 border-t border-line pt-3 font-mono text-[12px] leading-relaxed text-muted">
              {t("landing.index.note")}
            </p>
          </div>
        </section>

        <section id="work" aria-labelledby="work-title" className="border-b border-line">
          <div className="mx-auto max-w-[1280px] px-5 py-14 sm:px-8 lg:px-12 lg:py-20">
            <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
              <div className="min-w-0">
                <p className="font-mono text-[12px] uppercase tracking-[0.2em] text-ink-soft">
                  {t("landing.jobs.eyebrow")}
                </p>
                <h2
                  id="work-title"
                  className="mt-2 max-w-[12ch] text-balance font-display text-[clamp(30px,4.4vw,52px)] leading-[1.02] tracking-[-0.03em]"
                >
                  {t("landing.jobs.title")}
                </h2>
                <p className="mt-4 max-w-[46ch] text-sm leading-[1.7] text-ink-soft">
                  {t("landing.jobs.body")}
                </p>
              </div>

              <div className="min-w-0 border-t border-line">
                {jobs.map((job, index) => {
                  const Icon = job.icon;
                  return (
                    <article
                      key={job.title}
                      className="grid grid-cols-[1.75rem_1fr] gap-x-3 border-b border-line py-5 sm:grid-cols-[2rem_1fr_1.25fr] sm:gap-x-5"
                    >
                      <span aria-hidden="true" className="pt-0.5 font-mono text-[12px] text-muted">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <div className="flex min-w-0 items-start gap-2.5">
                        <Icon
                          size={17}
                          strokeWidth={1.7}
                          className="mt-0.5 shrink-0 text-leaf"
                          aria-hidden="true"
                        />
                        <h3 className="font-display text-xl leading-tight tracking-[-0.01em]">
                          {job.title}
                        </h3>
                      </div>
                      <p className="col-start-2 mt-2 text-[15px] leading-relaxed text-ink-soft sm:col-start-3 sm:mt-0">
                        {job.body}
                      </p>
                    </article>
                  );
                })}
              </div>
            </div>

            <figure className="mt-10 border border-line bg-raised p-2 sm:p-3">
              <div className="flex items-center justify-between gap-3 border-b border-line px-1 pb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
                <span className="text-ink-soft">
                  {t("receive.eyebrow")} / {t("receive.title")}
                </span>
                <span aria-hidden="true">{t("landing.receive.figure")}</span>
              </div>
              <img
                src="/landing/receive-delivery.png"
                alt={t("landing.receive.alt")}
                width={1440}
                height={1000}
                loading="eager"
                decoding="async"
                className="mt-2 block h-auto w-full border border-line"
              />
              <figcaption className="mt-3 font-mono text-[12px] leading-relaxed text-muted">
                {t("landing.receive.caption")}
              </figcaption>
            </figure>
          </div>
        </section>

        <section
          id="stall"
          aria-labelledby="stall-title"
          className="border-b border-line bg-leaf-deep text-on-dark"
        >
          <div className="mx-auto max-w-[1280px] px-5 py-14 sm:px-8 lg:px-12 lg:py-20">
            <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
              <div className="min-w-0">
                <p className="font-mono text-[12px] uppercase tracking-[0.2em] text-celery">
                  {t("landing.stall.eyebrow")}
                </p>
                <h2
                  id="stall-title"
                  className="mt-2 max-w-[12ch] text-balance font-display text-[clamp(30px,4.4vw,52px)] leading-[1.02] tracking-[-0.03em] text-on-dark"
                >
                  {t("landing.stall.title")}
                </h2>
                <p className="mt-4 max-w-[48ch] text-sm leading-[1.7] text-on-dark/70">
                  {t("landing.stall.body")}
                </p>
              </div>

              <div className="min-w-0 border-t border-on-dark/20">
                {stallItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <article
                      key={item.title}
                      className="grid grid-cols-[2rem_1fr] gap-4 border-b border-on-dark/20 py-5"
                    >
                      <span className="flex h-8 w-8 items-center justify-center border border-on-dark/20 bg-on-dark/5 text-celery">
                        <Icon size={16} strokeWidth={1.7} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-display text-xl leading-tight text-on-dark">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-[15px] leading-relaxed text-on-dark/70">
                          {item.body}
                        </p>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        <section id="phone" aria-labelledby="phone-title" className="border-b border-line">
          <div className="mx-auto grid max-w-[1280px] gap-10 px-5 py-14 sm:px-8 lg:grid-cols-[1fr_320px] lg:items-center lg:gap-16 lg:px-12 lg:py-20">
            <div className="min-w-0">
              <p className="font-mono text-[12px] uppercase tracking-[0.2em] text-ink-soft">
                {t("landing.phone.eyebrow")}
              </p>
              <h2
                id="phone-title"
                className="mt-2 max-w-[13ch] text-balance font-display text-[clamp(30px,4.4vw,52px)] leading-[1.02] tracking-[-0.03em]"
              >
                {t("landing.phone.title")}
              </h2>
              <p className="mt-4 max-w-[48ch] text-sm leading-[1.7] text-ink-soft">
                {t("landing.phone.body")}
              </p>

              <ul className="mt-6 max-w-[54ch] border-t border-line">
                {phonePoints.map((point) => (
                  <li
                    key={point}
                    className="flex items-start gap-2.5 border-b border-line py-3 text-[15px] leading-relaxed text-ink-soft"
                  >
                    <Check
                      size={15}
                      strokeWidth={2}
                      className="mt-0.5 shrink-0 text-leaf"
                      aria-hidden="true"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <figure className="mx-auto w-full max-w-[260px] lg:max-w-[300px]">
              <div className="rounded-[2rem] border border-leaf-deep bg-leaf-deep p-2 shadow-lift">
                <div className="aspect-[390/844] overflow-hidden rounded-[1.4rem] bg-raised">
                  <img
                    src="/landing/stall-phone.png"
                    alt={t("landing.phone.alt")}
                    width={390}
                    height={2346}
                    loading="eager"
                    decoding="async"
                    className="h-full w-full object-cover object-top"
                  />
                </div>
              </div>
              <figcaption className="mt-3 text-center font-mono text-[12px] leading-relaxed text-muted">
                {t("landing.phone.caption")}
              </figcaption>
            </figure>
          </div>
        </section>

        <section aria-labelledby="close-title" className="border-b border-line bg-celery">
          <div className="mx-auto grid max-w-[1280px] gap-8 px-5 py-12 sm:px-8 lg:grid-cols-[1fr_auto] lg:items-end lg:px-12 lg:py-16">
            <div className="min-w-0">
              <p className="font-mono text-[12px] uppercase tracking-[0.2em] text-leaf-deep/80">
                {t("landing.close.eyebrow")}
              </p>
              <h2
                id="close-title"
                className="mt-2 font-display text-[clamp(32px,5vw,56px)] leading-[1] tracking-[-0.03em] text-leaf-deep"
              >
                {t("landing.close.title")}
              </h2>
              <p className="mt-3 max-w-[52ch] text-sm leading-relaxed text-leaf-deep/80">
                {t("landing.close.body")}
              </p>
              <p className="mt-4 font-mono text-[12px] uppercase tracking-[0.14em] text-leaf-deep/80">
                {t("landing.close.note")}
              </p>
            </div>
            <Link
              href="/login"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded bg-leaf-deep px-5 text-sm font-semibold text-on-dark transition-opacity hover:opacity-90 focus-visible:outline-leaf-deep lg:w-auto"
            >
              {t("landing.cta.open")}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="bg-paper">
        <div className="mx-auto max-w-[1280px] px-5 py-8 sm:px-8 lg:px-12">
          <div className="flex flex-col gap-5 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-celery text-leaf-deep">
                <Leaf size={16} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span>
                <span className="block font-display text-sm leading-none">{t("app.name")}</span>
                <span className="mt-1 block font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
                  {t("landing.footer.tagline")}
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] text-ink-soft">
              <Link
                href="/login"
                className="underline decoration-line underline-offset-4 hover:text-ink"
              >
                {t("landing.footer.staff")}
              </Link>
              <a
                href="#main"
                className="underline decoration-line underline-offset-4 hover:text-ink"
              >
                {t("landing.footer.top")}
              </a>
            </div>
          </div>

          <p className="mt-5 font-mono text-[12px] leading-relaxed text-muted">
            {t("landing.footer.local")}
          </p>
        </div>
      </footer>
    </>
  );
}
