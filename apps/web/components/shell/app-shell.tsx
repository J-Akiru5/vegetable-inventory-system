"use client";

import { cn } from "@vis/ui";
import {
  ArrowDownToLine,
  ChartColumn,
  LayoutDashboard,
  type LucideIcon,
  Package,
  ScrollText,
  Search,
  Settings,
  ShoppingBasket,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { localTodayLabel } from "@/lib/client/format";
import { BottomNav } from "./bottom-nav";
import { SyncChip } from "./sync-chip";
import { Wordmark } from "./wordmark";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  fillOnActive?: boolean;
}

const LEDGER_NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/inventory", label: "Inventory", icon: Package },
  { href: "/receive", label: "Receive", icon: ArrowDownToLine },
  { href: "/movements", label: "Movements", icon: ScrollText },
];

const STALL_NAV: NavItem[] = [
  { href: "/reorder", label: "Reorder", icon: ShoppingBasket },
  { href: "/suppliers", label: "Suppliers", icon: Truck },
  { href: "/reports", label: "Reports", icon: ChartColumn },
];

const SECTION_LABELS: { prefix: string; label: string }[] = [
  { prefix: "/inventory", label: "Stock" },
  { prefix: "/receive", label: "Receive" },
  { prefix: "/movements", label: "Movements" },
  { prefix: "/reorder", label: "Reorder" },
  { prefix: "/suppliers", label: "Suppliers" },
  { prefix: "/reports", label: "Reports" },
  { prefix: "/settings", label: "Settings" },
  { prefix: "/more", label: "More" },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function sectionFor(pathname: string): string {
  return SECTION_LABELS.find((entry) => pathname.startsWith(entry.prefix))?.label ?? "Dashboard";
}

function GlobalSearch() {
  const router = useRouter();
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
          placeholder="Search stock, SKU or barcode…"
          aria-label="Search stock"
          className="h-8 w-56 rounded-sm border border-line bg-raised pl-8 pr-2 text-[12px] text-ink placeholder:text-ink-soft/80 focus:border-leaf focus:outline-none"
        />
      </form>
    </search>
  );
}

function SidebarLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = isActive(pathname, item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-3 rounded px-2.5 py-2 text-[13.5px] font-medium transition-colors",
        active ? "bg-paper/10 text-paper" : "text-paper/65 hover:bg-paper/5 hover:text-paper",
      )}
    >
      <Icon
        size={17}
        strokeWidth={1.8}
        className={cn(active ? "text-celery" : "text-paper/50 group-hover:text-paper/80")}
        aria-hidden="true"
      />
      <span>{item.label}</span>
      {active ? (
        <span className="ml-auto h-1.5 w-1.5 rounded-full bg-celery" aria-hidden="true" />
      ) : null}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const [today, setToday] = useState("");

  useEffect(() => {
    const update = () => setToday(localTodayLabel());
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] flex-col overflow-y-auto bg-leaf-deep text-paper lg:flex">
        <div className="px-5 pb-4 pt-6">
          <Wordmark />
        </div>

        <nav className="flex-1 px-3" aria-label="Primary">
          <p className="px-2.5 font-mono text-[9px] uppercase tracking-[0.2em] text-paper/65">
            Ledger
          </p>
          <ul className="mt-1.5 space-y-0.5">
            {LEDGER_NAV.map((item) => (
              <li key={item.href}>
                <SidebarLink item={item} pathname={pathname} />
              </li>
            ))}
          </ul>
          <p className="mt-6 px-2.5 font-mono text-[9px] uppercase tracking-[0.2em] text-paper/65">
            Stall
          </p>
          <ul className="mt-1.5 space-y-0.5">
            {STALL_NAV.map((item) => (
              <li key={item.href}>
                <SidebarLink item={item} pathname={pathname} />
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-paper/10 p-3.5">
          <Link
            href="/receive"
            className="flex h-11 items-center justify-center gap-2 rounded border border-celery/60 bg-celery text-[13px] font-bold text-leaf-deep transition-colors hover:bg-celery/90"
          >
            <ArrowDownToLine size={17} strokeWidth={1.9} aria-hidden="true" />
            Receive stock
          </Link>
          <div className="mt-3.5 flex items-center justify-between gap-2">
            <SyncChip variant="full" surface="dark" />
            <Link
              href="/settings"
              className="flex h-7 w-7 items-center justify-center rounded border border-paper/15 text-paper/60 transition-colors hover:bg-paper/10 hover:text-paper"
            >
              <Settings size={15} strokeWidth={1.8} aria-hidden="true" />
              <span className="sr-only">Settings</span>
            </Link>
          </div>
          <p className="mt-3 font-mono text-[9px] uppercase tracking-[0.14em] text-paper/65">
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
              <Link
                href="/settings"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-raised font-mono text-[11px] font-medium text-leaf"
              >
                <span aria-hidden="true">A</span>
                <span className="sr-only">Settings and account</span>
              </Link>
            </div>
          </div>
        </header>

        <div className="sticky top-0 z-20 hidden h-12 items-center justify-between gap-6 border-b border-line bg-paper px-10 lg:flex">
          <div className="flex items-baseline gap-2 text-[12px]">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
              Ledger
            </span>
            <span className="text-line" aria-hidden="true">
              /
            </span>
            <span className="font-medium text-ink-soft">{sectionFor(pathname)}</span>
          </div>
          <div className="flex items-center gap-3">
            <GlobalSearch />
            <SyncChip />
            <Link
              href="/settings"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-raised font-mono text-[11px] font-medium text-leaf"
            >
              <span aria-hidden="true">A</span>
              <span className="sr-only">Settings and account</span>
            </Link>
          </div>
        </div>

        <main className="mx-auto w-full max-w-[1280px] px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:pb-14 lg:pt-7">
          {children}
        </main>
      </div>

      <BottomNav pathname={pathname} />
    </div>
  );
}
