"use client";

import { cn } from "@vis/ui";
import {
  ArrowDownToLine,
  Building2,
  ChartColumn,
  Check,
  ChevronsUpDown,
  Globe2,
  LayoutDashboard,
  type LucideIcon,
  Moon,
  Package,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Sun,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { AssistantActionRunner } from "@/components/assistant/action-runner";
import { AssistantDock } from "@/components/assistant/assistant-dock";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { useTheme } from "@/components/providers/theme-provider";
import { assistantNavTarget } from "@/lib/ai/actions";
import { localTodayLabel } from "@/lib/client/format";
import type { Permission } from "@/lib/client/types";
import type { MessageKey } from "@/lib/i18n";
import { BottomNav } from "./bottom-nav";
import { SyncChip } from "./sync-chip";
import { Wordmark } from "./wordmark";

interface NavItem {
  href: string;
  key: MessageKey;
  icon: LucideIcon;
  permission?: Permission;
}

const LEDGER_NAV: NavItem[] = [
  { href: "/", key: "nav.dashboard", icon: LayoutDashboard, permission: "view_dashboard" },
  { href: "/inventory", key: "nav.inventory", icon: Package, permission: "view_inventory" },
  { href: "/receive", key: "nav.receive", icon: ArrowDownToLine, permission: "record_movements" },
  { href: "/movements", key: "nav.movements", icon: ScrollText, permission: "view_movements" },
];

const STALL_NAV: NavItem[] = [
  { href: "/reorder", key: "nav.reorder", icon: ShoppingBasket, permission: "view_inventory" },
  { href: "/suppliers", key: "nav.suppliers", icon: Truck, permission: "view_inventory" },
  { href: "/reports", key: "nav.reports", icon: ChartColumn, permission: "view_reports" },
  { href: "/assistant", key: "nav.assistant", icon: Sparkles, permission: "use_ai" },
];

const SECTION_KEYS: { prefix: string; key: MessageKey }[] = [
  { prefix: "/inventory", key: "nav.inventory" },
  { prefix: "/receive", key: "nav.receive" },
  { prefix: "/movements", key: "nav.movements" },
  { prefix: "/reorder", key: "nav.reorder" },
  { prefix: "/suppliers", key: "nav.suppliers" },
  { prefix: "/reports", key: "nav.reports" },
  { prefix: "/assistant", key: "nav.assistant" },
  { prefix: "/settings", key: "nav.settings" },
  { prefix: "/more", key: "nav.more" },
  { prefix: "/superadmin", key: "nav.superadmin" },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function GlobalSearch() {
  const router = useRouter();
  const { t } = useI18n();
  const [value, setValue] = useState("");
  return (
    <search className="relative block">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const query = value.trim();
          router.push(query ? `/inventory?q=${encodeURIComponent(query)}` : "/inventory");
        }}
      >
        <Search
          size={14}
          strokeWidth={1.8}
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-soft"
          aria-hidden="true"
        />
        <input
          type="search"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={`${t("common.search")} — ${t("inventory.searchPlaceholder")}`}
          aria-label={t("common.search")}
          data-assistant-target="global-search"
          className="h-8 w-64 rounded-sm border border-line-strong bg-raised pl-8 pr-2 text-[14px] text-ink placeholder:text-muted focus:border-leaf focus:outline-none"
        />
      </form>
    </search>
  );
}

function SidebarLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const { t } = useI18n();
  const active = isActive(pathname, item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      data-assistant-target={assistantNavTarget(item.href)}
      className={cn(
        "group flex items-center gap-3 rounded px-2.5 py-2 text-[15.5px] font-medium transition-colors",
        active
          ? "bg-on-dark/10 text-on-dark"
          : "text-on-dark/80 hover:bg-on-dark/5 hover:text-on-dark",
      )}
    >
      <Icon
        size={17}
        strokeWidth={1.8}
        className={cn(active ? "text-celery" : "text-on-dark/80 group-hover:text-on-dark/80")}
        aria-hidden="true"
      />
      <span>{t(item.key)}</span>
      {active ? (
        <span className="ml-auto h-1.5 w-1.5 rounded-full bg-celery" aria-hidden="true" />
      ) : null}
    </Link>
  );
}

function OrgSwitcher() {
  const { session, switchOrg } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const memberships = (session?.memberships ?? []).filter(
    (membership) => membership.orgStatus === "active",
  );
  const current = session?.org;
  if (!current || memberships.length <= 1) {
    return (
      <div className="flex items-center gap-2 px-1 text-on-dark/75">
        <Building2 size={14} aria-hidden="true" />
        <span className="truncate text-[13.5px] font-medium">{current?.name ?? t("app.name")}</span>
      </div>
    );
  }
  return (
    <details className="group relative">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded px-1 py-1 text-on-dark/75 hover:bg-on-dark/5 hover:text-on-dark">
        <Building2 size={14} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{current.name}</span>
        <ChevronsUpDown size={12} aria-hidden="true" />
      </summary>
      <div className="absolute bottom-full left-0 z-40 mb-2 w-60 rounded border border-line bg-raised p-1.5 text-ink shadow-lift">
        <p className="px-2 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
          {t("superadmin.organizations")}
        </p>
        {memberships.map((membership) => (
          <button
            key={membership.orgId}
            type="button"
            disabled={busy}
            onClick={async (event) => {
              setBusy(true);
              try {
                await switchOrg(membership.orgId);
                router.refresh();
                const details = event.currentTarget.closest("details");
                if (details) details.open = false;
              } catch (switchError) {
                window.alert(
                  switchError instanceof Error
                    ? switchError.message
                    : "Could not switch organization",
                );
              } finally {
                setBusy(false);
              }
            }}
            aria-current={membership.orgId === current.id ? "true" : undefined}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[14.5px] hover:bg-ink/5"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{membership.orgName}</span>
              <span className="block text-[12.5px] text-muted">
                {t(`role.${membership.role}` as MessageKey)}
              </span>
            </span>
            {membership.orgId === current.id ? (
              <span className="flex items-center gap-1">
                <Check size={14} className="text-leaf" aria-hidden="true" />
                <span className="sr-only">{t("common.current")}</span>
              </span>
            ) : null}
          </button>
        ))}
      </div>
    </details>
  );
}

function ThemeButton({ dark = false }: { dark?: boolean }) {
  const { resolved, setTheme } = useTheme();
  const { t } = useI18n();
  const next = resolved === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={t(next === "dark" ? "theme.dark" : "theme.light")}
      title={t(next === "dark" ? "theme.dark" : "theme.light")}
      data-assistant-target="theme-toggle"
      className={cn(
        "flex h-7 w-7 items-center justify-center rounded border transition-colors",
        dark
          ? "border-on-dark/15 text-on-dark/80 hover:bg-on-dark/10 hover:text-on-dark"
          : "border-line bg-raised text-ink-soft hover:border-ink/25 hover:text-ink",
      )}
    >
      {resolved === "dark" ? (
        <Sun size={14} strokeWidth={1.8} aria-hidden="true" />
      ) : (
        <Moon size={14} strokeWidth={1.8} aria-hidden="true" />
      )}
    </button>
  );
}

function LanguageSelect({ dark = false }: { dark?: boolean }) {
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

function UserAvatar() {
  const { session } = useAuth();
  const initial = session?.user.name?.trim().charAt(0).toUpperCase() || "A";
  return (
    <Link
      href="/settings"
      data-assistant-target="nav-settings"
      className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-raised font-mono text-[13px] font-medium text-leaf"
    >
      <span aria-hidden="true">{initial}</span>
      <span className="sr-only">{session?.user.name ?? "Settings and account"}</span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const { can, session } = useAuth();
  const { t } = useI18n();
  const [today, setToday] = useState("");

  useEffect(() => {
    const update = () => setToday(localTodayLabel());
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const section = SECTION_KEYS.find((entry) => pathname.startsWith(entry.prefix));
  const sectionLabel = section ? t(section.key) : t("nav.dashboard");
  const allowed = (item: NavItem) => !item.permission || can(item.permission);
  const ledger = LEDGER_NAV.filter(allowed);
  const stall = STALL_NAV.filter(allowed);

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] flex-col overflow-y-auto bg-leaf-deep text-on-dark lg:flex">
        <div className="px-5 pb-4 pt-6">
          <Wordmark />
        </div>

        <nav className="flex-1 px-3" aria-label="Primary">
          {ledger.length > 0 ? (
            <>
              <p className="px-2.5 font-mono text-[11px] uppercase tracking-[0.2em] text-on-dark/80">
                {t("nav.ledger")}
              </p>
              <ul className="mt-1.5 space-y-0.5">
                {ledger.map((item) => (
                  <li key={item.href}>
                    <SidebarLink item={item} pathname={pathname} />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {stall.length > 0 ? (
            <>
              <p className="mt-6 px-2.5 font-mono text-[11px] uppercase tracking-[0.2em] text-on-dark/80">
                {t("nav.stall")}
              </p>
              <ul className="mt-1.5 space-y-0.5">
                {stall.map((item) => (
                  <li key={item.href}>
                    <SidebarLink item={item} pathname={pathname} />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {session?.platformAdmin ? (
            <>
              <p className="mt-6 px-2.5 font-mono text-[11px] uppercase tracking-[0.2em] text-on-dark/80">
                {t("nav.platform")}
              </p>
              <ul className="mt-1.5 space-y-0.5">
                <li>
                  <SidebarLink
                    item={{
                      href: "/superadmin",
                      key: "nav.superadmin",
                      icon: ShieldCheck,
                    }}
                    pathname={pathname}
                  />
                </li>
              </ul>
            </>
          ) : null}
        </nav>

        <div className="border-t border-on-dark/10 p-3.5">
          <OrgSwitcher />
          {can("record_movements") ? (
            <Link
              href="/receive"
              data-assistant-target="receive-stock"
              className="mt-3 flex h-11 items-center justify-center gap-2 rounded border border-celery/60 bg-celery text-[15px] font-bold text-leaf-deep transition-colors hover:bg-celery/90"
            >
              <ArrowDownToLine size={17} strokeWidth={1.9} aria-hidden="true" />
              {t("nav.receive")}
            </Link>
          ) : null}
          <div className="mt-3.5">
            <SyncChip variant="full" surface="dark" />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <LanguageSelect dark />
            <div className="flex items-center gap-1.5">
              <ThemeButton dark />
              <Link
                href="/settings"
                data-assistant-target="nav-settings"
                className="flex h-7 w-7 items-center justify-center rounded border border-on-dark/15 text-on-dark/75 transition-colors hover:bg-on-dark/10 hover:text-on-dark"
              >
                <Settings size={15} strokeWidth={1.8} aria-hidden="true" />
                <span className="sr-only">{t("nav.settings")}</span>
              </Link>
            </div>
          </div>
          <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.14em] text-on-dark/80">
            {today || "\u00a0"}
          </p>
        </div>
      </aside>

      <div className="lg:pl-[264px]">
        <header className="sticky top-0 z-20 border-b border-line bg-paper px-4 lg:hidden">
          <div className="flex h-14 items-center justify-between gap-2">
            <Wordmark compact />
            <div className="flex items-center gap-2">
              <SyncChip />
              <ThemeButton />
              <UserAvatar />
            </div>
          </div>
        </header>

        <div className="sticky top-0 z-20 hidden h-12 items-center justify-between gap-6 border-b border-line bg-paper px-10 lg:flex">
          <div className="flex items-baseline gap-2 text-[14px]">
            <span className="font-mono text-[12px] uppercase tracking-[0.16em] text-ink-soft">
              {t("nav.ledger")}
            </span>
            <span className="text-line" aria-hidden="true">
              /
            </span>
            <span className="font-medium text-ink-soft">{sectionLabel}</span>
            {session?.org ? (
              <>
                <span className="text-line" aria-hidden="true">
                  /
                </span>
                <span className="font-mono text-[12px] uppercase tracking-[0.12em] text-muted">
                  {session.org.name}
                </span>
              </>
            ) : null}
          </div>
          <div className="flex items-center gap-3">
            {can("view_inventory") ? <GlobalSearch /> : null}
            <SyncChip />
            <LanguageSelect />
            <ThemeButton />
            <UserAvatar />
          </div>
        </div>

        <main className="mx-auto w-full max-w-[1280px] px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:pb-14 lg:pt-7">
          {children}
        </main>
      </div>

      <BottomNav pathname={pathname} />
      <AssistantActionRunner />
      <AssistantDock />
    </div>
  );
}
