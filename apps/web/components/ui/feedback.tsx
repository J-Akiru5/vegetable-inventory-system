import { Button, cn } from "@vis/ui";
import { CircleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-sm bg-ink/10 motion-reduce:animate-none", className)}
    />
  );
}

const STAT_KEYS = ["stat-1", "stat-2", "stat-3", "stat-4"] as const;
const ROW_KEYS = ["row-1", "row-2", "row-3", "row-4", "row-5", "row-6", "row-7", "row-8"] as const;

export function StatsSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4", className)}>
      {STAT_KEYS.map((key) => (
        <div key={key} className="border-t border-line pt-3">
          <Skeleton className="h-2.5 w-24" />
          <Skeleton className="mt-2 h-8 w-28" />
          <Skeleton className="mt-2 h-2.5 w-32" />
        </div>
      ))}
    </div>
  );
}

export function RowsSkeleton({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-0", className)} aria-hidden="true">
      {ROW_KEYS.slice(0, Math.min(rows, ROW_KEYS.length)).map((key) => (
        <div
          key={key}
          className="flex items-center justify-between gap-4 border-b border-line/70 py-3"
        >
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-2.5 w-24" />
          </div>
          <Skeleton className="h-3.5 w-16" />
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading" role="status">
      <div className="border-b border-line pb-5">
        <Skeleton className="h-2.5 w-20" />
        <Skeleton className="mt-3 h-9 w-64 max-w-full" />
        <Skeleton className="mt-3 h-3 w-96 max-w-full" />
      </div>
      <StatsSkeleton />
      <div className="grid gap-8 lg:grid-cols-2">
        <RowsSkeleton rows={4} />
        <RowsSkeleton rows={4} />
      </div>
    </div>
  );
}

export function EmptyPanel({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="border border-dashed border-line bg-raised/60 px-5 py-8">
      {Icon ? (
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-leaf/10 text-leaf">
          <Icon size={17} strokeWidth={1.7} />
        </span>
      ) : null}
      <h3 className={cn("font-display text-lg tracking-[-0.01em]", Icon ? "mt-3" : "")}>{title}</h3>
      <p className="mt-1.5 max-w-[60ch] text-sm text-ink-soft">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorPanel({
  title = "This screen did not load",
  message,
  onRetry,
  action,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  action?: ReactNode;
}) {
  return (
    <div role="alert" className="border border-beet/25 bg-beet/5 px-5 py-6">
      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-beet">
        <CircleAlert size={14} strokeWidth={1.8} />
        Error
      </div>
      <h3 className="mt-2 font-display text-xl tracking-[-0.01em]">{title}</h3>
      <p className="mt-1.5 max-w-[62ch] text-sm leading-relaxed text-ink-soft">{message}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {onRetry ? (
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
        {action}
      </div>
    </div>
  );
}
