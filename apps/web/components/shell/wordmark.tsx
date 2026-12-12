import { cn } from "@vis/ui";
import { Leaf } from "lucide-react";
import Link from "next/link";

export function Wordmark({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <Link
      href="/"
      aria-label="Vegetable Inventory — dashboard"
      className={cn("flex min-w-0 items-center gap-2.5", className)}
    >
      <span
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full",
          compact ? "h-8 w-8 bg-leaf text-celery" : "h-9 w-9 bg-celery text-leaf-deep",
        )}
      >
        <Leaf size={compact ? 16 : 18} strokeWidth={1.9} />
      </span>
      <span className="min-w-0">
        <span
          className={cn(
            "block truncate font-display leading-none tracking-[-0.01em]",
            compact ? "text-[17px]" : "text-[18px]",
          )}
        >
          Vegetable Inventory
        </span>
        {!compact ? (
          <span className="mt-1 block font-mono text-[11px] uppercase tracking-[0.16em] text-on-dark/80">
            Market ledger · v0.2.0
          </span>
        ) : null}
      </span>
    </Link>
  );
}
