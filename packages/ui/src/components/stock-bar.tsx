import { cn } from "../lib/cn";

export function StockBar({
  value,
  max,
  status = "ok",
  label = "Stock level",
  className,
}: {
  value: number;
  max: number;
  status?: "ok" | "low" | "out";
  label?: string;
  className?: string;
}) {
  const safeMax = Math.max(1, max);
  const pct = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));
  const fill = status === "out" ? "bg-beet" : status === "low" ? "bg-carrot" : "bg-leaf";
  return (
    <div
      className={cn("h-1 w-full overflow-hidden rounded-full bg-line/70", className)}
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-300", fill)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
