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
  primary?: boolean;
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
    primary: true,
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
    alsoActiveFor: ["/movements", "/reorder", "/suppliers", "/reports", "/settings"],
  },
];

function isActive(pathname: string, item: MobileItem): boolean {
  if (item.href === "/") return pathname === "/";
  if (pathname === item.href || pathname.startsWith(`${item.href}/`)) return true;
  return item.alsoActiveFor?.some((path) => pathname.startsWith(path)) ?? false;
}

function MobileTab({ item, active }: { item: MobileItem; active: boolean }) {
  const { t } = useI18n();
  const iconRef = useRef<HTMLSpanElement>(null);
  const reduced = usePrefersReducedMotion();
  const Icon = item.icon;

  useEffect(() => {
    const element = iconRef.current;
    if (!element || reduced || !active) return;
    const tween = gsap.fromTo(
      element,
      { scale: 0.9, opacity: 0.7 },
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
      className="flex select-none flex-col items-center justify-center gap-1 outline-offset-[-4px]"
    >
      <span ref={iconRef} className="flex h-8 items-center justify-center">
        {item.primary ? (
          <span
            className={cn(
              "flex h-8 w-9 items-center justify-center rounded-full transition-colors duration-150",
              active ? "bg-leaf text-celery" : "bg-leaf/10 text-leaf",
            )}
          >
            <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
          </span>
        ) : (
          <Icon
            size={20}
            strokeWidth={active ? 2.1 : 1.7}
            fill={active && item.fillOnActive ? "currentColor" : "none"}
            className={active ? "text-leaf" : "text-ink-soft"}
            aria-hidden="true"
          />
        )}
      </span>
      <span
        className={cn(
          "max-w-[74px] truncate text-[12px] font-semibold leading-none tracking-[0.01em]",
          active ? "text-leaf" : "text-ink-soft",
        )}
      >
        {t(item.key)}
      </span>
      <span
        aria-hidden="true"
        className={cn("h-[3px] w-5 rounded-full", active ? "bg-celery" : "bg-transparent")}
      />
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
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-raised lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div
        className="mx-auto grid h-16 max-w-lg"
        style={{ gridTemplateColumns: `repeat(${Math.max(items.length, 1)}, minmax(0, 1fr))` }}
      >
        {items.map((item) => (
          <MobileTab key={item.href} item={item} active={isActive(pathname, item)} />
        ))}
      </div>
    </nav>
  );
}
