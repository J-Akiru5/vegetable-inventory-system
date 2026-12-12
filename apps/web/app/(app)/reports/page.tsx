"use client";

import { cn, Stat } from "@vis/ui";
import { ChartColumn, Trash2 } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/components/providers/language-provider";
import { EmptyPanel, ErrorPanel, RowsSkeleton, StatsSkeleton } from "@/components/ui/feedback";
import { CountUp, PageEnter, StaggerList } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { api } from "@/lib/client/api";
import { formatDateShort, formatMoney, formatQty } from "@/lib/client/format";
import type { ReportsData } from "@/lib/client/types";
import { useResource } from "@/lib/client/use-resource";
import { useSync } from "@/lib/offline/sync";

const DAY_OPTIONS = [7, 30, 90];

function dayLabel(value: string): string {
  return formatDateShort(`${value}T12:00:00`);
}

function TrendChart({ trend }: { trend: ReportsData["movementTrend"] }) {
  if (trend.length === 0) {
    return <p className="text-[15px] text-ink-soft">No movement days in this window.</p>;
  }
  const max = Math.max(
    1,
    ...trend.flatMap((day) => [day.receivedMilli, day.issuedMilli, day.wastedMilli]),
  );
  const first = trend[0];
  const last = trend[trend.length - 1];
  return (
    <div>
      <div className="flex h-28 items-end gap-[2px] border-b border-line pb-px">
        {trend.map((day) => {
          const title = `${dayLabel(day.date)} · received ${formatQty(day.receivedMilli, "piece", {
            withUnit: false,
          })}, issued ${formatQty(day.issuedMilli, "piece", { withUnit: false })}, wasted ${formatQty(
            day.wastedMilli,
            "piece",
            { withUnit: false },
          )}`;
          return (
            <div
              key={day.date}
              title={title}
              role="img"
              aria-label={title}
              className="flex h-full min-w-0 flex-1 items-end justify-center gap-px"
            >
              <span
                className="w-1/3 min-w-0 rounded-t-sm bg-leaf"
                style={{ height: `${Math.max(2, (day.receivedMilli / max) * 100)}%` }}
              />
              <span
                className="w-1/3 min-w-0 rounded-t-sm bg-ink-soft/60"
                style={{ height: `${Math.max(2, (day.issuedMilli / max) * 100)}%` }}
              />
              <span
                className="w-1/3 min-w-0 rounded-t-sm bg-beet"
                style={{ height: `${Math.max(2, (day.wastedMilli / max) * 100)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px] uppercase tracking-[0.1em] text-ink-soft">
        <span>{dayLabel(first.date)}</span>
        <span>{dayLabel(last.date)}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-soft">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-leaf" /> Received
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-ink-soft/60" /> Issued
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-beet" /> Wasted
        </span>
        <span className="ml-auto font-mono text-[11px] uppercase tracking-[0.1em]">
          Relative volume
        </span>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  const { t, category } = useI18n();
  const sync = useSync();
  const [days, setDays] = useState(7);
  const resource = useResource<ReportsData>(`/api/reports?days=${days}`, () => api.reports(days));
  const data = resource.data;
  const currency = sync.catalog?.settings.currency ?? "PHP";
  const unitById = new Map(
    (sync.catalog?.products ?? []).map((product) => [product.id, product.unit]),
  );

  const wasteTotal = data?.wasteByReason.reduce((sum, entry) => sum + entry.valueCentavos, 0) ?? 0;
  const wasteMax = Math.max(1, ...(data?.wasteByReason.map((entry) => entry.valueCentavos) ?? [1]));
  const categoryMax = Math.max(
    1,
    ...(data?.valueByCategory.map((entry) => entry.valueCentavos) ?? [1]),
  );

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("reports.eyebrow")}
        title={t("reports.title")}
        description={t("reports.description")}
        actions={
          <fieldset className="flex rounded border border-line bg-raised p-0.5">
            <legend className="sr-only">Report period</legend>
            {DAY_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={days === option}
                onClick={() => setDays(option)}
                className={cn(
                  "h-8 rounded-sm px-3 text-[14px] font-semibold transition-colors",
                  days === option ? "bg-leaf text-paper" : "text-ink-soft hover:bg-paper",
                )}
              >
                {option}d
              </button>
            ))}
          </fieldset>
        }
      />

      {!data && resource.error ? (
        <div className="mt-6">
          <ErrorPanel
            title={t("reports.didNotLoad")}
            message={resource.error}
            onRetry={resource.refresh}
          />
        </div>
      ) : null}

      {!data && !resource.error ? (
        <div className="mt-6 space-y-8">
          <StatsSkeleton />
          <div className="grid gap-8 lg:grid-cols-2">
            <RowsSkeleton rows={4} />
            <RowsSkeleton rows={4} />
          </div>
        </div>
      ) : null}

      {data ? (
        <>
          {resource.fromCache ? (
            <p className="mt-3 text-[13.5px] text-ink-soft">
              Cached report from the last successful load.
            </p>
          ) : null}

          <div className="mt-6 grid grid-cols-1 gap-x-5 gap-y-5 sm:grid-cols-3">
            <Stat
              label={`${t("reports.received")} / ${data.days}d`}
              value={
                <CountUp
                  value={data.totals.receivedCentavos}
                  format={(value) => formatMoney(value, currency)}
                />
              }
              hint="stock bought in"
            />
            <Stat
              label={`${t("reports.issued")} / ${data.days}d`}
              value={
                <CountUp
                  value={data.totals.issuedCentavos}
                  format={(value) => formatMoney(value, currency)}
                />
              }
              hint="moved out at cost"
            />
            <Stat
              label={`${t("reports.wasted")} / ${data.days}d`}
              tone={data.totals.wastedCentavos > 0 ? "bad" : "default"}
              value={
                <CountUp
                  value={data.totals.wastedCentavos}
                  format={(value) => formatMoney(value, currency)}
                />
              }
              hint="spoilage and damage"
            />
          </div>

          <div className="mt-9 grid gap-9 lg:grid-cols-2">
            <Section eyebrow={t("reports.wasteByReason")} title={t("reports.wasteByReason")}>
              {data.wasteByReason.length === 0 ? (
                <EmptyPanel
                  icon={Trash2}
                  title="No waste recorded"
                  description={`Nothing was written off in the last ${data.days} days. Keep it that way.`}
                />
              ) : (
                <StaggerList key={`waste-${data.days}-${data.wasteByReason.length}`}>
                  {data.wasteByReason.map((entry) => (
                    <div
                      key={entry.reason}
                      className="border-b border-line/70 py-2.5 last:border-0"
                    >
                      <div className="flex items-baseline justify-between gap-3 text-[14.5px]">
                        <span className="font-medium capitalize">{entry.reason}</span>
                        <span className="num">{formatMoney(entry.valueCentavos, currency)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-line/70">
                        <div
                          className="h-full rounded-full bg-beet"
                          style={{
                            width: `${Math.max(
                              2,
                              Math.round((entry.valueCentavos / wasteMax) * 100),
                            )}%`,
                          }}
                        />
                      </div>
                      <div className="mt-1 text-[13px] text-ink-soft">
                        {wasteTotal > 0
                          ? `${Math.round((entry.valueCentavos / wasteTotal) * 100)}% of waste value`
                          : "No value"}
                      </div>
                    </div>
                  ))}
                </StaggerList>
              )}
            </Section>

            <Section eyebrow={t("reports.valueByCategory")} title={t("reports.valueByCategory")}>
              {data.valueByCategory.length === 0 ? (
                <EmptyPanel
                  icon={ChartColumn}
                  title="No stock value yet"
                  description="Receive stock to see how value splits across categories."
                />
              ) : (
                <StaggerList key={`category-${data.days}-${data.valueByCategory.length}`}>
                  {data.valueByCategory.map((entry) => (
                    <div
                      key={entry.category}
                      className="border-b border-line/70 py-2.5 last:border-0"
                    >
                      <div className="flex items-baseline justify-between gap-3 text-[14.5px]">
                        <span className="font-medium">{category(entry.category)}</span>
                        <span className="num">{formatMoney(entry.valueCentavos, currency)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-line/70">
                        <div
                          className="h-full rounded-full bg-leaf"
                          style={{
                            width: `${Math.max(
                              2,
                              Math.round((entry.valueCentavos / categoryMax) * 100),
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </StaggerList>
              )}
            </Section>
          </div>

          <div className="mt-9 grid gap-9 lg:grid-cols-[1.15fr_0.85fr]">
            <Section eyebrow={t("reports.trend")} title={t("reports.trend")}>
              <TrendChart trend={data.movementTrend} />
            </Section>

            <Section eyebrow={t("reports.topWaste")} title={t("reports.topWaste")}>
              {data.topWasteProducts.length === 0 ? (
                <EmptyPanel
                  title="Nothing wasted"
                  description={`No product lost value to waste in the last ${data.days} days.`}
                />
              ) : (
                <StaggerList key={`top-${data.days}-${data.topWasteProducts.length}`}>
                  {data.topWasteProducts.map((entry) => {
                    const unit = unitById.get(entry.productId);
                    return (
                      <div
                        key={entry.productId}
                        className="flex items-baseline justify-between gap-3 border-b border-line/70 py-2.5 last:border-0"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-[15px] font-semibold">{entry.name}</div>
                          <div className="num mt-0.5 text-[13px] text-ink-soft">
                            {unit
                              ? formatQty(entry.quantityMilli, unit)
                              : `${formatQty(entry.quantityMilli, "piece", { withUnit: false })} u`}
                          </div>
                        </div>
                        <span className="num shrink-0 text-[14.5px] font-medium text-beet">
                          {formatMoney(entry.valueCentavos, currency)}
                        </span>
                      </div>
                    );
                  })}
                </StaggerList>
              )}
            </Section>
          </div>

          <p className="mt-6 font-mono text-[12px] uppercase tracking-[0.12em] text-ink-soft">
            Generated {new Date(data.generatedAt).toLocaleString()}
          </p>
        </>
      ) : null}
    </PageEnter>
  );
}
