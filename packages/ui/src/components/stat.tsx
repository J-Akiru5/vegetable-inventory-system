import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export function Stat({
  label,
  value,
  hint,
  tone = "default",
  variant = "ruled",
  className,
  children,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "default" | "warn" | "bad" | "good";
  variant?: "ruled" | "plain";
  className?: string;
  children?: ReactNode;
}) {
  const toneClass =
    tone === "bad"
      ? "text-beet"
      : tone === "warn"
        ? "text-carrot"
        : tone === "good"
          ? "text-leaf"
          : "text-ink";
  return (
    <div
      className={cn(
        variant === "plain"
          ? "flex h-full flex-col bg-paper p-3 sm:p-4"
          : "border-t border-line pt-3",
        className,
      )}
    >
      <div className="font-mono text-[12px] uppercase tracking-[0.14em] text-ink-soft">{label}</div>
      <div
        className={cn(
          "mt-2 font-display text-[clamp(26px,3vw,32px)] leading-none tracking-[-0.03em]",
          toneClass,
        )}
      >
        {value}
      </div>
      {hint ? <div className="mt-auto pt-2 text-[14px] text-ink-soft">{hint}</div> : null}
      {children}
    </div>
  );
}
