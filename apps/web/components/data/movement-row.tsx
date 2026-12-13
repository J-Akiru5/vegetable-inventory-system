import { cn } from "@vis/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { MovementBadge } from "@/components/ui/badges";
import {
  formatDateTime,
  formatMoney,
  formatQty,
  formatSignedQty,
  unitLabel,
} from "@/lib/client/format";
import type { Movement, Unit } from "@/lib/client/types";

export function movementQuantityText(movement: Movement, unit?: Unit): string {
  if (unit) return formatSignedQty(movement.quantityMilli, unit);
  const core = formatQty(movement.quantityMilli, "piece", { withUnit: false });
  return `${movement.quantityMilli > 0 ? "+" : ""}${core} u`;
}

export function MovementRow({
  movement,
  unit,
  currency = "PHP",
  compact = false,
  showProduct = true,
  queued = false,
  action,
  className,
}: {
  movement: Movement;
  unit?: Unit;
  currency?: string;
  compact?: boolean;
  showProduct?: boolean;
  queued?: boolean;
  /** Optional row action, e.g. the permission-gated print-slip button. */
  action?: ReactNode;
  className?: string;
}) {
  const positive = movement.quantityMilli > 0;
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 border-b border-line/70 py-2.5 last:border-0",
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <MovementBadge type={movement.type} />
          {queued ? (
            <span className="rounded-sm border border-sky/60 bg-sky/30 px-1.5 py-0.5 font-mono text-[12px] uppercase tracking-[0.08em] text-ink-soft">
              Queued
            </span>
          ) : null}
          {showProduct ? (
            <Link
              href={`/inventory/${movement.productId}`}
              className="truncate text-[15.5px] font-semibold underline-offset-2 hover:underline"
            >
              {movement.productName || "Unknown product"}
            </Link>
          ) : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13.5px] text-ink-soft">
          <span className="num">{formatDateTime(movement.occurredAt)}</span>
          {movement.reason ? <span>· {movement.reason}</span> : null}
          {movement.note ? <span className="min-w-0 truncate">· {movement.note}</span> : null}
          {movement.createdBy ? (
            <span className="hidden sm:inline">· {movement.createdBy}</span>
          ) : null}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <div className={cn("num text-[15.5px] font-medium", positive ? "text-leaf" : "text-beet")}>
          {movementQuantityText(movement, unit)}
        </div>
        {!compact && movement.type === "receive" && movement.unitCostCentavos !== null ? (
          <div className="num mt-0.5 text-[12px] text-ink-soft">
            @ {formatMoney(movement.unitCostCentavos, currency)}/{unit ? unitLabel(unit) : "u"}
          </div>
        ) : null}
        {action}
      </div>
    </div>
  );
}
