"use client";

import { Badge, Button, cn } from "@vis/ui";
import {
  ChartColumn,
  ChevronRight,
  CloudOff,
  Database,
  FileText,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  TriangleAlert,
  Truck,
  Wifi,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { type ThemeChoice, useTheme } from "@/components/providers/theme-provider";
import { MovementBadge } from "@/components/ui/badges";
import { EmptyPanel } from "@/components/ui/feedback";
import { PageEnter } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { assistantNavTarget } from "@/lib/ai/actions";
import { formatDateTime, formatQty, relativeTime } from "@/lib/client/format";
import type { Unit } from "@/lib/client/types";
import type { MessageKey } from "@/lib/i18n";
import { useSync } from "@/lib/offline/sync";

const THEME_CHOICES: { value: ThemeChoice; key: MessageKey }[] = [
  { value: "light", key: "settings.themeLight" },
  { value: "dark", key: "settings.themeDark" },
  { value: "system", key: "settings.themeSystem" },
];

const LINKS = [
  {
    href: "/assistant",
    labelKey: "nav.assistant",
    descriptionKey: "more.descAssistant",
    icon: Sparkles,
    permission: "use_ai",
  },
  {
    href: "/reorder",
    labelKey: "nav.reorder",
    descriptionKey: "more.descReorder",
    icon: ShoppingBasket,
    permission: "view_inventory",
  },
  {
    href: "/suppliers",
    labelKey: "nav.suppliers",
    descriptionKey: "more.descSuppliers",
    icon: Truck,
  },
  {
    href: "/reports",
    labelKey: "nav.reports",
    descriptionKey: "more.descReports",
    permission: "view_reports",
    icon: ChartColumn,
  },
  {
    href: "/movements",
    labelKey: "nav.movements",
    descriptionKey: "more.descMovements",
    icon: ScrollText,
  },
  {
    href: "/documents",
    labelKey: "nav.documents",
    descriptionKey: "more.descDocuments",
    icon: FileText,
    permission: "view_movements",
  },
  {
    href: "/settings",
    labelKey: "nav.settings",
    descriptionKey: "more.descSettings",
    icon: Settings,
  },
  {
    href: "/settings/data",
    labelKey: "data.title",
    descriptionKey: "more.descData",
    icon: Database,
    permission: "manage_catalog",
  },
  {
    href: "/superadmin",
    labelKey: "nav.superadmin",
    descriptionKey: "more.descSuperadmin",
    icon: ShieldCheck,
    platformOnly: true,
  },
] as Array<{
  href: string;
  labelKey: MessageKey;
  descriptionKey: MessageKey;
  icon: typeof ShoppingBasket;
  permission?: "use_ai" | "view_inventory" | "view_reports" | "view_movements" | "manage_catalog";
  platformOnly?: boolean;
}>;

export default function MorePage() {
  const sync = useSync();
  const router = useRouter();
  const { t, locale, setLocale, labels, locales } = useI18n();
  const { theme, setTheme } = useTheme();
  const { can, session, switchOrg } = useAuth();
  const links = LINKS.filter(
    (entry) =>
      (!entry.permission || can(entry.permission)) &&
      (!entry.platformOnly || session?.platformAdmin),
  );
  const unitById = new Map<string, Unit>(
    (sync.catalog?.products ?? []).map((product) => [product.id, product.unit]),
  );
  const conflicts = sync.outbox.filter((row) => row.status === "conflict");
  const queued = sync.outbox.filter((row) => row.status === "queued" || row.status === "error");

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("nav.more")}
        title={t("more.title")}
        description={t("more.description")}
      />

      {/* Compact width: language and theme where a thumb can reach them. */}
      <section
        aria-labelledby="mobile-preferences"
        className="mt-6 rounded-3xl border border-[color:var(--m3-outline-variant)] bg-[color:var(--m3-surface-2)] p-4 lg:hidden"
      >
        <h2 id="mobile-preferences" className="text-[16px] font-semibold">
          {t("mobile.preferences")}
        </h2>
        <p className="mt-1 max-w-[46ch] text-[13.5px] leading-relaxed text-ink-soft">
          {t("mobile.languageBody")}
        </p>

        <fieldset className="mt-4">
          <legend className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
            {t("settings.language")}
          </legend>
          <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-full border border-line bg-raised p-1">
            {locales.map((entry) => (
              <button
                key={entry}
                type="button"
                aria-pressed={locale === entry}
                onClick={() => setLocale(entry)}
                className={cn(
                  "h-12 rounded-full text-[14px] transition-colors",
                  locale === entry
                    ? "bg-[color:var(--m3-primary-container)] font-semibold text-[color:var(--m3-on-primary-container)]"
                    : "m3-state font-medium text-ink-soft",
                )}
              >
                {labels[entry]}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-4">
          <legend className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
            {t("settings.theme")}
          </legend>
          <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-full border border-line bg-raised p-1">
            {THEME_CHOICES.map((choice) => (
              <button
                key={choice.value}
                type="button"
                aria-pressed={theme === choice.value}
                onClick={() => setTheme(choice.value)}
                className={cn(
                  "h-12 rounded-full text-[14px] transition-colors",
                  theme === choice.value
                    ? "bg-[color:var(--m3-primary-container)] font-semibold text-[color:var(--m3-on-primary-container)]"
                    : "m3-state font-medium text-ink-soft",
                )}
              >
                {t(choice.key)}
              </button>
            ))}
          </div>
        </fieldset>
      </section>

      {sync.authRequired ? (
        <div
          role="status"
          className="mt-6 flex items-start gap-3 border border-beet/40 bg-beet/5 px-4 py-4"
        >
          <TriangleAlert size={18} className="mt-0.5 shrink-0 text-beet" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[15.5px] font-semibold">{t("error.session")}</p>
            <p className="mt-1 text-[14px] leading-relaxed text-ink-soft">
              {sync.pending > 0
                ? `${sync.pending} queued movement${sync.pending === 1 ? "" : "s"} ${sync.pending === 1 ? "is" : "are"} still on this device. Sign in again to sync ${sync.pending === 1 ? "it" : "them"}.`
                : "Queued movements stay on this device until you sign in again."}
            </p>
            <Link href="/login?next=%2Fmore" className="mt-2 inline-block">
              <Button size="sm" className="h-12 lg:h-9">
                {t("login.submit")}
              </Button>
            </Link>
          </div>
        </div>
      ) : null}

      <div className="mt-6 grid gap-9 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-9">
          {session && session.memberships.length > 1 ? (
            <Section
              eyebrow={t("more.organization")}
              title={session.org?.name ?? t("more.organization")}
            >
              <label className="block">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
                  {t("more.activeOrg")}
                </span>
                <select
                  value={session.org?.id ?? ""}
                  onChange={(event) => {
                    if (event.target.value) {
                      void switchOrg(event.target.value).then(() => router.refresh());
                    }
                  }}
                  className="mt-1 h-10 w-full rounded border border-line-strong bg-raised px-3 text-sm text-ink focus:border-leaf focus:outline-none"
                >
                  {session.memberships
                    .filter((membership) => membership.orgStatus === "active")
                    .map((membership) => (
                      <option key={membership.orgId} value={membership.orgId}>
                        {membership.orgName} - {t(`role.${membership.role}` as MessageKey)}
                      </option>
                    ))}
                </select>
              </label>
              <p className="mt-2 text-[13.5px] text-ink-soft">{t("more.orgScope")}</p>
            </Section>
          ) : null}

          <Section
            id="sync"
            eyebrow={t("more.connection")}
            title={t("more.sync")}
            className="scroll-mt-20"
          >
            <div className="border border-line bg-raised px-4 py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {sync.online ? (
                    <Wifi size={16} className="text-leaf" />
                  ) : (
                    <WifiOff size={16} className="text-carrot" />
                  )}
                  <span className="text-[15.5px] font-semibold">
                    {sync.online ? t("more.online") : t("more.offline")}
                  </span>
                  <span className="font-mono text-[12px] uppercase tracking-[0.1em] text-ink-soft">
                    {sync.syncing ? t("more.syncingNow") : t("more.localFirst")}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void sync.flush()}
                  disabled={!sync.online || sync.syncing || sync.authRequired || sync.pending === 0}
                  className="h-12 lg:h-9"
                >
                  <RefreshCw size={13} className={sync.syncing ? "animate-spin" : ""} />
                  {t("common.syncNow")}
                </Button>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-3 text-[14px]">
                <div>
                  <dt className="text-ink-soft">{t("more.waitingToSync")}</dt>
                  <dd className="num mt-0.5 text-[17px] font-medium">{sync.pending}</dd>
                </div>
                <div>
                  <dt className="text-ink-soft">{t("more.conflicts")}</dt>
                  <dd className="num mt-0.5 text-[17px] font-medium">{sync.conflicts}</dd>
                </div>
                <div>
                  <dt className="text-ink-soft">{t("more.lastMovementSync")}</dt>
                  <dd className="mt-0.5">{relativeTime(sync.lastSyncedAt)}</dd>
                </div>
                <div>
                  <dt className="text-ink-soft">{t("more.catalogSnapshot")}</dt>
                  <dd className="mt-0.5">{relativeTime(sync.lastCatalogSync)}</dd>
                </div>
              </dl>
            </div>

            <p className="mt-3 flex items-start gap-2 text-[13.5px] leading-relaxed text-ink-soft">
              <CloudOff size={14} className="mt-0.5 shrink-0" />
              {t("more.offlineHint")}
            </p>
          </Section>

          <Section eyebrow={t("more.conflicts")} title={t("more.conflicts")}>
            {conflicts.length === 0 ? (
              <EmptyPanel title={t("more.noConflicts")} description={t("more.noConflictsBody")} />
            ) : (
              <div className="space-y-2">
                {conflicts.map((row) => (
                  <div
                    key={row.id ?? row.idempotencyKey}
                    className="border border-beet/30 bg-beet/5 px-3 py-3"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <MovementBadge type={row.payload.type} />
                      <Badge tone="bad">{t("more.conflict")}</Badge>
                      <span className="text-[15px] font-semibold">
                        {row.productName ?? t("more.unknownProduct")}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[14px] leading-relaxed text-ink-soft">
                      {row.message ?? t("more.serverRejected")}
                    </p>
                    <p className="num mt-1 text-[13px] text-ink-soft">
                      {formatQty(
                        row.payload.quantityMilli,
                        unitById.get(row.payload.productId) ?? "piece",
                      )}{" "}
                      - {t("more.queued")} {formatDateTime(new Date(row.createdAt).toISOString())}
                    </p>
                    <div className="mt-2 flex gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => row.id !== undefined && void sync.retryConflict(row.id)}
                        disabled={!sync.online || sync.authRequired}
                        className="h-12 lg:h-9"
                      >
                        {t("more.retry")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => row.id !== undefined && void sync.dismissConflict(row.id)}
                        className="h-12 lg:h-9"
                      >
                        {t("more.dismiss")}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {queued.length > 0 ? (
            <Section eyebrow={t("more.waiting")} title={t("more.queuedMovements")}>
              <div className="border-t border-line">
                {queued.map((row) => (
                  <div
                    key={row.id ?? row.idempotencyKey}
                    className="flex items-center justify-between gap-3 border-b border-line/70 py-2.5 last:border-0"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <MovementBadge type={row.payload.type} />
                        <span className="truncate text-[15px] font-semibold">
                          {row.productName ?? t("more.unknownProduct")}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[13px] text-ink-soft">
                        {formatDateTime(new Date(row.createdAt).toISOString())}
                        {row.message ? ` · ${row.message}` : ""}
                      </p>
                    </div>
                    <span className="num shrink-0 text-[14.5px] text-ink-soft">
                      {formatQty(
                        row.payload.quantityMilli,
                        unitById.get(row.payload.productId) ?? "piece",
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </Section>
          ) : null}
        </div>

        <div className="space-y-9">
          <Section eyebrow={t("more.shortcuts")} title={t("more.goTo")}>
            <div className="border-t border-line">
              {links.map((entry) => {
                const Icon = entry.icon;
                return (
                  <Link
                    key={entry.href}
                    href={entry.href}
                    data-assistant-target={assistantNavTarget(entry.href)}
                    className="flex items-center gap-3 border-b border-line/70 py-3 transition-colors last:border-0 hover:bg-raised/70"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-leaf/10 text-leaf">
                      <Icon size={16} strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15.5px] font-semibold">{t(entry.labelKey)}</span>
                      <span className="block truncate text-[13.5px] text-ink-soft">
                        {t(entry.descriptionKey)}
                      </span>
                    </span>
                    <ChevronRight size={16} className="shrink-0 text-ink-soft" />
                  </Link>
                );
              })}
            </div>
          </Section>

          <Section eyebrow="PWA" title={t("more.pwa")}>
            <div className="flex items-start gap-3 border border-line bg-raised px-4 py-4">
              <Smartphone size={18} className="mt-0.5 shrink-0 text-leaf" />
              <p className="max-w-[46ch] text-[14px] leading-relaxed text-ink-soft">
                {t("more.pwaBody")}
              </p>
            </div>
          </Section>
        </div>
      </div>
    </PageEnter>
  );
}
