import type { HTMLAttributes } from "react";
import { cn } from "../lib/cn";

type Tone = "neutral" | "good" | "warn" | "bad" | "info";

const tones: Record<Tone, string> = {
  neutral: "bg-ink/5 text-ink-soft border-ink/10",
  good: "bg-leaf/10 text-leaf border-leaf/20",
  warn: "bg-carrot/10 text-carrot border-carrot/25",
  bad: "bg-beet/10 text-beet border-beet/25",
  info: "bg-sky/30 text-ink-soft border-sky/60",
};

export function Badge({
  tone = "neutral",
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em]",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
