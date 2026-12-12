"use client";

import { Button, EmptyState, Stat, StockBar } from "@vis/ui";
import { ArrowDownToLine, Clock, PackageOpen, ScrollText } from "lucide-react";
import Link from "next/link";
import { MovementRow } from "@/components/data/movement-row";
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
}: {
  categories: DashboardData["categoryBreakdown"];
  currency: string;
}) {
  if (categories.length === 0) {
    return <p className="text-[13px] text-ink-soft">No stock value yet.</p>;
  }
  const max = Math.max(1, ...categories.map((entry) => entry.valueCentavos));
  return (
    <div>
      {[...categories]
        .sort((a, b) => b.valueCentavos - a.valueCentavos)
        .map((entry) => (
          <div key={entry.category} className="border-b border-line/70 py-2 last:border-0">
            <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
              <span className="truncate font-medium">{entry.category}</span>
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
        eyebrow="Dashboard"
        title="The stall, at a glance"
        description="What the stock is worth, what needs reordering, what is expiring, and what spoiled this week."
        actions={
          <>
            <Link href="/movements" className="hidden sm:block">
              <Button variant="secondary" size="md">
                <ScrollText size={15} strokeWidth={1.8} />
                Ledger
              </Button>
            </Link>
            <Link href="/receive">
              <Button size="md">
                <ArrowDownToLine size={15} strokeWidth={1.9} />
                Receive stock
              </Button>
            </Link>
          </>
        }
      />

      {showedDerived ? (
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border border-carrot/25 bg-carrot/10 px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
          <span className="font-semibold text-beet">Offline view.</span>
          Built from the last cached catalog. Waste totals and recent movements need a sync.
        </p>
      ) : resource.fromCache && resource.updatedAt ? (
        <p className="mt-3 text-[11.5px] text-ink-soft">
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
            title="No stock yet"
            description="The ledger is empty. Receive the first crate to see value, low stock and expiry here."
            action={
              <Link href="/receive">
                <Button>
                  <ArrowDownToLine size={15} strokeWidth={1.9} />
                  Receive the first crate
                </Button>
              </Link>
            }
          />
        </div>
      ) : null}

      {data && !brandNew ? (
        <>
          <div className="mt-6 grid grid-cols-2 gap-x-5 gap-y-5 lg:grid-cols-4">
            <Stat
              label="Inventory value"
              value={
                <CountUp
                  value={data.kpis.inventoryValueCentavos}
                  format={(value) => formatMoney(value, currency)}
                />
              }
              hint="live ledger value"
            />
            <Stat
              label="Low stock"
              tone={data.kpis.lowStockCount > 0 ? "warn" : "default"}
              value={<CountUp value={data.kpis.lowStockCount} format={(value) => String(value)} />}
              hint="at or below reorder point"
            />
            <Stat
              label="Expiring · 3 days"
              tone={data.kpis.expiringCount > 0 ? "bad" : "default"}
              value={<CountUp value={data.kpis.expiringCount} format={(value) => String(value)} />}
              hint="lots to sell or use first"
            />
            <Stat
              label="Waste · 7 days"
              tone={data.kpis.waste7dCentavos > 0 ? "bad" : "default"}
              value={
                <CountUp
                  value={data.kpis.waste7dCentavos}
                  format={(value) => formatMoney(value, currency)}
                />
              }
              hint={`${data.kpis.movementCount7d} movements this week`}
            />
          </div>

          <div className="mt-9 grid gap-9 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="space-y-9">
              <Section
                eyebrow="Reorder"
                title="Low stock"
                action={
                  <span className="flex items-center gap-3">
                    <Link href="/reorder" className="text-leaf underline-offset-4 hover:underline">
                      Plan reorder
                    </Link>
                    <Link
                      href="/inventory"
                      className="text-leaf underline-offset-4 hover:underline"
                    >
                      All stock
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
                        className="block border-b border-line/70 py-2.5 transition-colors last:border-0 hover:bg-raised/60"
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="truncate text-[13.5px] font-semibold">
                            {product.name}
                          </span>
                          <span className="num shrink-0 text-[12.5px]">
                            {formatQty(product.stockMilli, product.unit)}
                          </span>
                        </div>
                        <StockBar
                          value={product.stockMilli}
                          max={Math.max(product.reorderPointMilli * 2, 1)}
                          status={product.status}
                          className="mt-1.5"
                        />
                        <div className="mt-1 flex items-baseline justify-between gap-3 text-[11px] text-ink-soft">
                          <span>{product.category}</span>
                          <span>reorder {formatQty(product.reorderPointMilli, product.unit)}</span>
                        </div>
                      </Link>
                    ))}
                  </StaggerList>
                )}
              </Section>

              <Section
                eyebrow="Ledger"
                title="Recent movements"
                action={
                  <Link href="/movements" className="text-leaf underline-offset-4 hover:underline">
                    Open ledger
                  </Link>
                }
              >
                {data.recentMovements.length === 0 ? (
                  <EmptyPanel
                    icon={ScrollText}
                    title="No movements yet"
                    description="Receives, issues and waste will appear here as they are recorded."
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

            <div className="space-y-9">
              <Section eyebrow="FEFO" title="Expiring soon">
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
                        className="flex items-baseline justify-between gap-3 border-b border-line/70 py-2.5 transition-colors last:border-0 hover:bg-raised/60"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-[13.5px] font-semibold">
                            {nameById.get(lot.productId) ?? lot.lotCode}
                          </div>
                          <div className="mt-0.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-soft">
                            {lot.lotCode}
                            {lot.supplierName ? ` · ${lot.supplierName}` : ""}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-[11.5px] font-medium text-beet">
                            {expiryLabel(lot.expiresAt)}
                          </div>
                          <div className="num text-[11px] text-ink-soft">
                            {formatQty(lot.stockMilli, unitById.get(lot.productId) ?? "piece")}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </StaggerList>
                )}
              </Section>

              <Section eyebrow="Where the money sits" title="Value by category">
                <CategoryBars categories={data.categoryBreakdown} currency={currency} />
              </Section>
            </div>
          </div>
        </>
      ) : null}
    </PageEnter>
  );
}
