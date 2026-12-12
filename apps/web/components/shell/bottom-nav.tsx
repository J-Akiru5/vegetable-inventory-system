"use client";

import { cn } from "@vis/ui";
import { gsap } from "gsap";
import {
  ArrowDownToLine,
  Ellipsis,
  House,
  type LucideIcon,
  Package,
  ScrollText,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "@/components/ui/motion";

interface MobileItem {
  href: string;
  label: string;
  icon: LucideIcon;
  fillOnActive?: boolean;
  primary?: boolean;
  alsoActiveFor?: string[];
}

const ITEMS: MobileItem[] = [
  { href: "/", label: "Home", icon: House, fillOnActive: true },
  { href: "/inventory", label: "Stock", icon: Package, fillOnActive: true },
  { href: "/receive", label: "Receive", icon: ArrowDownToLine, primary: true },
  { href: "/movements", label: "Log", icon: ScrollText },
  {
    href: "/more",
    label: "More",
    icon: Ellipsis,
    fillOnActive: true,
    alsoActiveFor: ["/reorder", "/suppliers", "/reports", "/settings"],
  },
];

function isActive(pathname: string, item: MobileItem): boolean {
  if (item.href === "/") return pathname === "/";
  if (pathname === item.href || pathname.startsWith(`${item.href}/`)) return true;
  return item.alsoActiveFor?.some((path) => pathname.startsWith(path)) ?? false;
}

function MobileTab({ item, active }: { item: MobileItem; active: boolean }) {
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
          "text-[10px] font-semibold leading-none tracking-[0.01em]",
          active ? "text-leaf" : "text-ink-soft",
        )}
      >
        {item.label}
      </span>
      {item.href === "/more" ? (
        <span className="sr-only">: suppliers, reports and settings</span>
      ) : null}
      <span
        aria-hidden="true"
        className={cn("h-[3px] w-5 rounded-full", active ? "bg-celery" : "bg-transparent")}
      />
    </Link>
  );
}

export function BottomNav({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-raised lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5">
        {ITEMS.map((item) => (
          <MobileTab key={item.href} item={item} active={isActive(pathname, item)} />
        ))}
      </div>
    </nav>
  );
}
