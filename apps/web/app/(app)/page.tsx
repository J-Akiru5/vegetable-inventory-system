"use client";

import { Button, EmptyState, Stat, StockBar } from "@vis/ui";
import { ArrowDownToLine, Clock, PackageOpen, ScrollText, Sparkles } from "lucide-react";
import Link from "next/link";
import { MovementRow } from "@/components/data/movement-row";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { EmptyPanel, ErrorPanel, RowsSkeleton, StatsSkeleton } from "@/components/ui/feedback";
import { CountUp, PageEnter, StaggerList } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { api } from "@/lib/client/api";
import { dashboardFromCatalog } from "@/lib/client/derive";
import { expiryLabel, formatMoney, formatQty, relativeTime } from "@/lib/client/format";
import type { DashboardData } from "@/lib/client/types";
import { useResource } from "@/lib/client/use-resource";
import { useSync } from "@/lib/offline/sync";

function CategoryBars({
  categories,
  currency,
  categoryName,
}: {
  categories: DashboardData["categoryBreakdown"];
  currency: string;
  categoryName: (value: string) => string;
}) {
  if (categories.length === 0) {
    return <p className="text-[15px] text-ink-soft">No stock value yet.</p>;
  }
  const max = Math.max(1, ...categories.map((entry) => entry.valueCentavos));
  return (
    <div>
      {[...categories]
        .sort((a, b) => b.valueCentavos - a.valueCentavos)
        .map((entry) => (
          <div key={entry.category} className="border-b border-line/70 py-2 last:border-0">
            <div className="flex items-baseline justify-between gap-3 text-[14.5px]">
              <span className="truncate font-medium">{categoryName(entry.category)}</span>
              <span className="num shrink-0">{formatMoney(entry.valueCentavos, currency)}</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-line/70">
              <div
                className="h-full rounded-full bg-leaf"
                style={{
                  width: `${Math.max(2, Math.round((entry.valueCentavos / max) * 100))}%`,
                }}
              />
            </div>
          </div>
        ))}
    </div>
  );
}

export default function DashboardPage() {
  const sync = useSync();
  const { can } = useAuth();
  const { t, category } = useI18n();
  const resource = useResource<DashboardData>("/api/dashboard", () => api.dashboard());
  const currency = sync.catalog?.settings.currency ?? "PHP";

  const derived = sync.catalog ? dashboardFromCatalog(sync.catalog) : null;
  const data = resource.data ?? derived;
  const showedDerived = !resource.data && derived !== null;
  const unitById = new Map(
    (sync.catalog?.products ?? []).map((product) => [product.id, product.unit]),
  );
  const nameById = new Map(
    (sync.catalog?.products ?? []).map((product) => [product.id, product.name]),
  );

  const brandNew =
    !!resource.data &&
    data !== null &&
    data.kpis.inventoryValueCentavos === 0 &&
    data.lowStock.length === 0 &&
    data.recentMovements.length === 0 &&
    data.categoryBreakdown.length === 0;

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("dashboard.eyebrow")}
        title={t("dashboard.title")}
        description={t("dashboard.description")}
        actions={
          <>
            {can("use_ai") ? (
              <Link href="/assistant">
                <Button variant="secondary" size="md" className="h-12 lg:h-10">
                  <Sparkles size={15} strokeWidth={1.8} />
                  {t("dashboard.askAssistant")}
                </Button>
              </Link>
            ) : null}
            {can("view_movements") ? (
              <Link href="/movements" className="hidden sm:block">
                <Button variant="secondary" size="md">
                  <ScrollText size={15} strokeWidth={1.8} />
                  {t("movements.eyebrow")}
                </Button>
              </Link>
            ) : null}
            {can("record_movements") ? (
              <Link href="/receive" className="hidden lg:block">
                <Button size="md">
                  <ArrowDownToLine size={15} strokeWidth={1.9} />
                  {t("inventory.receiveStock")}
                </Button>
              </Link>
            ) : null}
          </>
        }
      />

      {showedDerived ? (
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border border-carrot/25 bg-carrot/10 px-3 py-2 text-[14px] leading-relaxed text-ink-soft">
          <span className="font-semibold text-beet">Offline view.</span>
          Built from the last cached catalog. Waste totals and recent movements need a sync.
        </p>
      ) : resource.fromCache && resource.updatedAt ? (
        <p className="mt-3 text-[13.5px] text-ink-soft">
          Cached copy · {relativeTime(resource.updatedAt)}
        </p>
      ) : null}

      {!data && resource.error ? (
        <div className="mt-6">
          <ErrorPanel
            message={resource.error}
            onRetry={resource.refresh}
            title="The dashboard did not load"
          />
        </div>
      ) : null}

      {!data && !resource.error ? (
        <div className="mt-6 space-y-8">
          <StatsSkeleton />
          <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
            <RowsSkeleton rows={4} />
            <RowsSkeleton rows={4} />
          </div>
        </div>
      ) : null}

      {data && brandNew ? (
        <div className="mt-6">
          <EmptyState
            icon={PackageOpen}
            title={t("dashboard.noStock")}
            description={t("dashboard.noStockBody")}
            action={
              can("record_movements") ? (
                <Link href="/receive">
                  <Button>
                    <ArrowDownToLine size={15} strokeWidth={1.9} />
                    {t("inventory.receiveStock")}
                  </Button>
                </Link>
              ) : undefined
            }
          />
        </div>
      ) : null}

      {data && !brandNew ? (
        <>
          <div className="mt-6 border-2 border-ink">
            <div className="ledger-kpi grid grid-cols-2 border-b-2 border-ink lg:grid-cols-4">
              <Stat
                variant="plain"
                label={t("dashboard.value")}
                value={
                  <CountUp
                    value={data.kpis.inventoryValueCentavos}
                    format={(value) => formatMoney(value, currency)}
                  />
                }
                hint={t("dashboard.valueHint")}
              />
              <Stat
                variant="plain"
                label={t("dashboard.low")}
                tone={data.kpis.lowStockCount > 0 ? "warn" : "default"}
                value={
                  <CountUp value={data.kpis.lowStockCount} format={(value) => String(value)} />
                }
                hint={t("dashboard.lowHint")}
              />
              <Stat
                variant="plain"
                label={t("dashboard.expiring")}
                tone={data.kpis.expiringCount > 0 ? "bad" : "default"}
                value={
                  <CountUp value={data.kpis.expiringCount} format={(value) => String(value)} />
                }
                hint={t("dashboard.expiringHint")}
              />
              <Stat
                variant="plain"
                label={t("dashboard.waste")}
                tone={data.kpis.waste7dCentavos > 0 ? "bad" : "default"}
                value={
                  <CountUp
                    value={data.kpis.waste7dCentavos}
                    format={(value) => formatMoney(value, currency)}
                  />
                }
                hint={t("dashboard.movementsHint", { count: data.kpis.movementCount7d })}
              />
            </div>

            <div className="lg:grid lg:grid-cols-[1.15fr_0.85fr]">
              <div className="divide-y-2 divide-ink lg:border-r-2 lg:border-ink">
                <Section
                  variant="plain"
                  eyebrow={t("reorder.eyebrow")}
                  title={t("dashboard.lowTitle")}
                  action={
                    <span className="flex items-center gap-3">
                      <Link
                        href="/reorder"
                        className="inline-flex min-h-12 items-center text-leaf underline-offset-4 hover:underline lg:min-h-0"
                      >
                        {t("dashboard.planReorder")}
                      </Link>
                      <Link
                        href="/inventory"
                        className="inline-flex min-h-12 items-center text-leaf underline-offset-4 hover:underline lg:min-h-0"
                      >
                        {t("dashboard.allStock")}
                      </Link>
                    </span>
                  }
                >
                  {data.lowStock.length === 0 ? (
                    <EmptyPanel
                      title="Nothing below the line"
                      description="Every product is above its reorder point. The next delivery can wait."
                    />
                  ) : (
                    <StaggerList key={`low-${data.lowStock.length}`}>
                      {data.lowStock.slice(0, 6).map((product) => (
                        <Link
                          key={product.id}
                          href={`/inventory/${product.id}`}
                          className="block min-h-12 border-b border-line/70 py-2.5 transition-colors last:border-0 hover:bg-raised/60 lg:min-h-0"
                        >
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="truncate text-[15.5px] font-semibold">
                              {product.name}
                            </span>
                            <span className="num shrink-0 text-[14.5px]">
                              {formatQty(product.stockMilli, product.unit)}
                            </span>
                          </div>
                          <StockBar
                            value={product.stockMilli}
                            max={Math.max(product.reorderPointMilli * 2, 1)}
                            status={product.status}
                            className="mt-1.5"
                          />
                          <div className="mt-1 flex items-baseline justify-between gap-3 text-[13px] text-ink-soft">
                            <span>{category(product.category)}</span>
                            <span>
                              {t("inventory.reorderPoint")}{" "}
                              {formatQty(product.reorderPointMilli, product.unit)}
                            </span>
                          </div>
                        </Link>
                      ))}
                    </StaggerList>
                  )}
                </Section>

                <Section
                  variant="plain"
                  eyebrow={t("nav.ledger")}
                  title={t("dashboard.recentTitle")}
                  action={
                    <Link
                      href="/movements"
                      className="inline-flex min-h-12 items-center text-leaf underline-offset-4 hover:underline lg:min-h-0"
                    >
                      {t("dashboard.openLedger")}
                    </Link>
                  }
                >
                  {data.recentMovements.length === 0 ? (
                    <EmptyPanel
                      icon={ScrollText}
                      title={t("dashboard.noMovements")}
                      description={t("dashboard.noMovementsBody")}
                    />
                  ) : (
                    <StaggerList key={`movements-${data.recentMovements.length}`}>
                      {data.recentMovements.slice(0, 8).map((movement) => (
                        <MovementRow
                          key={movement.id}
                          movement={movement}
                          unit={unitById.get(movement.productId)}
                          currency={currency}
                          compact
                        />
                      ))}
                    </StaggerList>
                  )}
                </Section>
              </div>

              <div className="divide-y-2 divide-ink border-t-2 border-ink lg:border-t-0">
                <Section variant="plain" eyebrow="FEFO" title={t("dashboard.expiringTitle")}>
                  {data.expiring.length === 0 ? (
                    <EmptyPanel
                      icon={Clock}
                      title="Nothing expiring soon"
                      description="No lot expires in the next few days. Keep rotating oldest first."
                    />
                  ) : (
                    <StaggerList key={`expiring-${data.expiring.length}`}>
                      {data.expiring.slice(0, 6).map((lot) => (
                        <Link
                          key={lot.id}
                          href={`/inventory/${lot.productId}`}
                          className="flex min-h-12 items-baseline justify-between gap-3 border-b border-line/70 py-2.5 transition-colors last:border-0 hover:bg-raised/60 lg:min-h-0"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[15.5px] font-semibold">
                              {nameById.get(lot.productId) ?? lot.lotCode}
                            </div>
                            <div className="mt-0.5 font-mono text-[12.5px] uppercase tracking-[0.06em] text-ink-soft">
                              {lot.lotCode}
                              {lot.supplierName ? ` · ${lot.supplierName}` : ""}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="text-[13.5px] font-medium text-beet">
                              {expiryLabel(lot.expiresAt)}
                            </div>
                            <div className="num text-[13px] text-ink-soft">
                              {formatQty(lot.stockMilli, unitById.get(lot.productId) ?? "piece")}
                            </div>
                          </div>
                        </Link>
                      ))}
                    </StaggerList>
                  )}
                </Section>

                <Section
                  variant="plain"
                  eyebrow={t("reports.valueByCategory")}
                  title={t("inventory.value")}
                >
                  <CategoryBars
                    categories={data.categoryBreakdown}
                    currency={currency}
                    categoryName={category}
                  />
                </Section>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </PageEnter>
  );
}
