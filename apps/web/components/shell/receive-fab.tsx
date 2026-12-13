"use client";

import { cn } from "@vis/ui";
import { ArrowDownToLine } from "lucide-react";
import Link from "next/link";
import { useI18n } from "@/components/providers/language-provider";

/**
 * The one primary action on the stock screens. It rides above the navigation
 * bar, and above the sync snackbar when that is showing.
 */
export function ReceiveFab({ raised }: { raised: boolean }) {
  const { t } = useI18n();
  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-30 px-4 lg:hidden"
      style={{ bottom: "calc(6rem + env(safe-area-inset-bottom, 0px))" }}
    >
      <div className="mx-auto flex max-w-lg justify-end">
        <Link
          href="/receive"
          data-assistant-target="receive-stock"
          className={cn(
            "m3-fab m3-ripple pointer-events-auto flex h-14 items-center gap-2 rounded-2xl px-5 text-[15px] font-semibold",
            "transition-[transform,opacity] duration-200 motion-reduce:transition-none",
            raised && "-translate-y-[4.5rem]",
          )}
        >
          <ArrowDownToLine size={20} strokeWidth={2} aria-hidden="true" />
          <span>{t("nav.receive")}</span>
        </Link>
      </div>
    </div>
  );
}
