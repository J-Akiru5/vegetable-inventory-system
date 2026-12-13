"use client";

import { ArrowLeft, Leaf } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { ThemeButton, UserAvatar } from "./header-controls";
import { LanguageMenu } from "./language-menu";

/**
 * Material 3 small top app bar: leading brand or back, the current screen as
 * title, then account, language and theme actions at 48px touch targets.
 */
export function MobileTopBar({ title, backHref }: { title: string; backHref: string | null }) {
  const { t } = useI18n();
  const { session } = useAuth();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className="m3-appbar safe-top sticky top-0 z-30 lg:hidden"
      data-scrolled={scrolled ? "true" : "false"}
    >
      <div className="flex h-16 items-center gap-0.5 pl-1 pr-1.5">
        {backHref ? (
          <Link
            href={backHref}
            aria-label={t("mobile.back")}
            className="m3-state m3-ripple flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ink"
          >
            <ArrowLeft size={22} strokeWidth={2} aria-hidden="true" />
          </Link>
        ) : (
          <Link
            href="/"
            aria-label={t("nav.home")}
            className="m3-state m3-ripple flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-leaf text-[color:var(--btn-primary-text)]">
              <Leaf size={16} strokeWidth={1.9} aria-hidden="true" />
            </span>
          </Link>
        )}

        <div className="min-w-0 flex-1 px-1">
          <p className="truncate text-[19px] font-semibold leading-tight tracking-[-0.01em]">
            {title}
          </p>
          <p className="truncate text-[11.5px] leading-tight text-ink-soft">
            {session?.org?.name ?? t("app.tagline")}
          </p>
        </div>

        <LanguageMenu />
        <ThemeButton size="touch" />
        <UserAvatar size="touch" />
      </div>
    </header>
  );
}
