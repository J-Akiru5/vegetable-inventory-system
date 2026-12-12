import { cn } from "@vis/ui";
import type { ReactNode } from "react";

export function Overline({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("font-mono text-[12px] uppercase tracking-[0.2em] text-ink-soft", className)}>
      {children}
    </p>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0">
        {eyebrow ? <Overline>{eyebrow}</Overline> : null}
        <h1 className="mt-2 font-display text-[clamp(28px,4vw,42px)] leading-[1.04] tracking-[-0.02em]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-ink-soft">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Section({
  eyebrow,
  title,
  action,
  children,
  className,
  id,
  variant = "ruled",
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
  variant?: "ruled" | "plain";
}) {
  return (
    <section
      id={id}
      className={cn(
        variant === "plain" ? "bg-paper p-4 sm:p-5" : "border-t border-line pt-4",
        className,
      )}
    >
      <div
        className={cn(
          "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1",
          variant === "plain" ? "mb-4" : "mb-3",
        )}
      >
        <div className="min-w-0">
          {eyebrow ? (
            <div className="font-mono text-[12px] uppercase tracking-[0.16em] text-ink-soft">
              {eyebrow}
            </div>
          ) : null}
          <h2 className="mt-0.5 font-display text-xl leading-tight tracking-[-0.01em]">{title}</h2>
        </div>
        {action ? <div className="shrink-0 text-[14px]">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}
