"use client";

import { cn } from "@vis/ui";
import { gsap } from "gsap";
import {
  ArrowDownToLine,
  Ellipsis,
  House,
  type LucideIcon,
  Package,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { usePrefersReducedMotion } from "@/components/ui/motion";
import { assistantNavTarget } from "@/lib/ai/actions";
import type { Permission } from "@/lib/client/types";
import type { MessageKey } from "@/lib/i18n";

interface MobileItem {
  href: string;
  key: MessageKey;
  icon: LucideIcon;
  fillOnActive?: boolean;
  permission?: Permission;
  alsoActiveFor?: string[];
}

const ITEMS: MobileItem[] = [
  { href: "/", key: "nav.home", icon: House, fillOnActive: true, permission: "view_dashboard" },
  {
    href: "/inventory",
    key: "nav.stock",
    icon: Package,
    fillOnActive: true,
    permission: "view_inventory",
  },
  {
    href: "/receive",
    key: "nav.receive",
    icon: ArrowDownToLine,
    permission: "record_movements",
  },
  {
    href: "/assistant",
    key: "nav.assistant",
    icon: Sparkles,
    fillOnActive: true,
    permission: "use_ai",
  },
  {
    href: "/more",
    key: "nav.more",
    icon: Ellipsis,
    fillOnActive: true,
    alsoActiveFor: [
      "/movements",
      "/documents",
      "/reorder",
      "/suppliers",
      "/reports",
      "/settings",
    ],
  },
];

/** Material navigation bars cap at five destinations. */
const MAX_DESTINATIONS = 5;

function isActive(pathname: string, item: MobileItem): boolean {
  if (item.href === "/") return pathname === "/";
  if (pathname === item.href || pathname.startsWith(`${item.href}/`)) return true;
  return item.alsoActiveFor?.some((path) => pathname.startsWith(path)) ?? false;
}

function MobileTab({ item, active }: { item: MobileItem; active: boolean }) {
  const { t } = useI18n();
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const reduced = usePrefersReducedMotion();
  const Icon = item.icon;

  useEffect(() => {
    const element = indicatorRef.current;
    if (!element || reduced || !active) return;
    const tween = gsap.fromTo(
      element,
      { scale: 0.88, opacity: 0.75 },
      { scale: 1, opacity: 1, duration: 0.16, ease: "power2.out", clearProps: "transform,opacity" },
    );
    return () => {
      tween.kill();
    };
  }, [active, reduced]);

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      data-assistant-target={assistantNavTarget(item.href)}
      className="m3-ripple group relative flex min-h-12 select-none flex-col items-center justify-center gap-1 outline-offset-[-4px]"
    >
      <span
        ref={indicatorRef}
        className={cn(
          "m3-nav-indicator flex h-8 w-16 items-center justify-center rounded-full",
          active ? "bg-[color:var(--m3-nav-indicator)]" : "bg-transparent",
        )}
      >
        <Icon
          size={23}
          strokeWidth={active ? 2.2 : 1.75}
          fill={active && item.fillOnActive ? "currentColor" : "none"}
          className={
            active
              ? "text-[color:var(--m3-on-nav-indicator)]"
              : "text-ink-soft group-active:text-ink"
          }
          aria-hidden="true"
        />
      </span>
      <span
        className={cn(
          "max-w-[78px] truncate text-[12px] leading-none tracking-[0.01em]",
          active ? "font-semibold text-ink" : "font-medium text-ink-soft",
        )}
      >
        {t(item.key)}
      </span>
    </Link>
  );
}

export function BottomNav({ pathname }: { pathname: string }) {
  const { can, session } = useAuth();
  const items = ITEMS.filter((item) => !item.permission || can(item.permission));
  if (session?.platformAdmin) {
    items.push({
      href: "/superadmin",
      key: "nav.superadmin",
      icon: ShieldCheck,
      fillOnActive: true,
    });
  }
  // The assistant keeps a destination on phones until the bar is full; it is
  // always reachable from More and from the chat dock.
  if (items.length > MAX_DESTINATIONS) {
    const assistantIndex = items.findIndex((item) => item.href === "/assistant");
    if (assistantIndex >= 0) items.splice(assistantIndex, 1);
  }

  return (
    <nav
      aria-label="Primary"
      className="m3-nav-bar safe-bottom fixed inset-x-0 bottom-0 z-30 lg:hidden"
    >
      <div
        className="mx-auto grid h-20 max-w-lg"
        style={{ gridTemplateColumns: `repeat(${Math.max(items.length, 1)}, minmax(0, 1fr))` }}
      >
        {items.map((item) => (
          <MobileTab key={item.href} item={item} active={isActive(pathname, item)} />
        ))}
      </div>
    </nav>
  );
}
