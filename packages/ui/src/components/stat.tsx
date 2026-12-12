import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export function Stat({
  label,
  value,
  hint,
  tone = "default",
  className,
  children,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "default" | "warn" | "bad" | "good";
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
    <div className={cn("border-t border-line pt-3", className)}>
      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">{label}</div>
      <div className={cn("mt-1 font-display text-3xl leading-none tracking-[-0.03em]", toneClass)}>
        {value}
      </div>
      {hint ? <div className="mt-1.5 text-[12px] text-ink-soft">{hint}</div> : null}
      {children}
    </div>
  );
}
