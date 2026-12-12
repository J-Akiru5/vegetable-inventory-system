"use client";

import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePrefersReducedMotion } from "@/components/ui/motion";
import type { Movement, MovementType } from "@/lib/client/types";

const COLORS: Record<MovementType, string> = {
  receive: "var(--leaf)",
  issue: "var(--ink-soft)",
  waste: "var(--beet)",
  adjust: "var(--carrot)",
  return: "var(--sky)",
};

const LABELS: Record<MovementType, string> = {
  receive: "Received",
  issue: "Issued",
  waste: "Wasted",
  adjust: "Adjusted",
  return: "Returned",
};

const STACKED: MovementType[] = ["receive", "issue", "waste", "adjust", "return"];

interface DayRow {
  date: string;
  receive: number;
  issue: number;
  waste: number;
  adjust: number;
  return: number;
}

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function shortDay(value: string): string {
  const [, month, day] = value.split("-");
  return `${month}/${day}`;
}

export function MovementFlowChart({
  movements,
  period,
  scopeLabel,
}: {
  movements: Movement[];
  period: number;
  scopeLabel?: string;
}) {
  const reduced = usePrefersReducedMotion();
  const chartDays = period === 0 ? 90 : period;

  const daily = useMemo<DayRow[]>(() => {
    const map = new Map<string, DayRow>();
    const today = new Date();
    for (let offset = chartDays - 1; offset >= 0; offset -= 1) {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
        date.getDate(),
      ).padStart(2, "0")}`;
      map.set(key, { date: key, receive: 0, issue: 0, waste: 0, adjust: 0, return: 0 });
    }
    for (const movement of movements) {
      const key = dayKey(movement.occurredAt);
      const row = map.get(key);
      if (row) row[movement.type] += 1;
    }
    return [...map.values()];
  }, [movements, chartDays]);

  const mix = useMemo(() => {
    const counts = new Map<MovementType, number>();
    for (const movement of movements) {
      counts.set(movement.type, (counts.get(movement.type) ?? 0) + 1);
    }
    return STACKED.filter((type) => (counts.get(type) ?? 0) > 0).map((type) => ({
      type,
      label: LABELS[type],
      count: counts.get(type) ?? 0,
      color: COLORS[type],
    }));
  }, [movements]);

  const total = mix.reduce((sum, entry) => sum + entry.count, 0);

  if (total === 0) return null;

  return (
    <section className="mt-6 border-y border-line py-5" aria-labelledby="movement-flow-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div>
          <p className="font-mono text-[11.5px] uppercase tracking-[0.18em] text-muted">Activity</p>
          <h2 id="movement-flow-title" className="mt-1 font-display text-[24px] tracking-[-0.01em]">
            How the ledger moved
          </h2>
        </div>
        <span className="font-mono text-[12px] uppercase tracking-[0.12em] text-muted">
          {scopeLabel ?? `Last ${chartDays} days`} · row counts
        </span>
      </div>

      <div className="mt-4 grid gap-7 lg:grid-cols-[1.55fr_1fr]">
        <div className="min-w-0">
          <div className="h-52 w-full sm:h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daily} margin={{ top: 4, right: 2, bottom: 0, left: -18 }}>
                <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="2 4" />
                <XAxis
                  dataKey="date"
                  tickFormatter={shortDay}
                  minTickGap={32}
                  padding={{ left: 0, right: 18 }}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "var(--muted)", fontSize: 12, fontFamily: "var(--font-mono)" }}
                />
                <YAxis
                  allowDecimals={false}
                  width={34}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "var(--muted)", fontSize: 12, fontFamily: "var(--font-mono)" }}
                />
                <Tooltip
                  cursor={{ fill: "rgb(var(--line-rgb) / 0.35)" }}
                  contentStyle={{
                    background: "var(--paper-raised)",
                    border: "1px solid var(--line)",
                    borderRadius: 6,
                    fontSize: 13,
                    boxShadow: "0 8px 24px rgba(20,32,26,0.08)",
                  }}
                  labelStyle={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 12,
                    letterSpacing: "0.06em",
                    color: "var(--muted)",
                    marginBottom: 4,
                  }}
                  itemStyle={{ padding: "1px 0" }}
                />
                {STACKED.map((type) => (
                  <Bar
                    key={type}
                    dataKey={type}
                    name={LABELS[type]}
                    stackId="flow"
                    fill={COLORS[type]}
                    isAnimationActive={!reduced}
                    animationDuration={420}
                    animationEasing="ease-out"
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
            {STACKED.map((type) => (
              <span
                key={type}
                className="flex items-center gap-1.5 font-mono text-[11.5px] uppercase tracking-[0.08em] text-ink-soft"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: COLORS[type] }}
                  aria-hidden="true"
                />
                {LABELS[type]}
              </span>
            ))}
          </div>
        </div>

        <div className="min-w-0 pr-1 lg:border-l lg:border-line lg:pl-7">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-mono text-[11.5px] uppercase tracking-[0.14em] text-muted">
              Movement mix
            </p>
            <span className="num text-[15px] text-ink">
              {total} <span className="font-sans text-[13px] text-muted">rows</span>
            </span>
          </div>
          <ul className="mt-3 space-y-2.5">
            {mix.map((entry) => {
              const pct = Math.round((entry.count / total) * 100);
              return (
                <li key={entry.type}>
                  <div className="flex items-baseline justify-between gap-3 text-[14px]">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-sm"
                        style={{ backgroundColor: entry.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-ink-soft">{entry.label}</span>
                    </span>
                    <span className="num shrink-0 text-ink">{entry.count}</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-line/60">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max(2, pct)}%`, backgroundColor: entry.color }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
            Row counts, not mixed units. Money and COGS live in Reports.
          </p>
        </div>
      </div>
    </section>
  );
}
