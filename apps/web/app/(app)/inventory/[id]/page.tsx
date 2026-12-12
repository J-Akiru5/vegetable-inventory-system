"use client";

import { Button, StockBar } from "@vis/ui";
import {
  ChevronLeft,
  ClipboardList,
  PackageOpen,
  Pencil,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { MovementRow } from "@/components/data/movement-row";
import { type MovementMode, MovementSheet } from "@/components/data/movement-sheet";
import { ProductSheet } from "@/components/data/product-sheet";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { StatusBadge } from "@/components/ui/badges";
import { EmptyPanel, ErrorPanel, PageSkeleton } from "@/components/ui/feedback";
import { PageEnter, StaggerList } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { api } from "@/lib/client/api";
import {
  expiryLabel,
  formatDateShort,
  formatMoney,
  formatQty,
  unitLabel,
} from "@/lib/client/format";
import type { Lot, Product, ProductDetailResponse } from "@/lib/client/types";
import { useResource } from "@/lib/client/use-resource";
import { useSync } from "@/lib/offline/sync";

function sortFefo(lots: Lot[]): Lot[] {
  return [...lots].sort((a, b) => {
    const aTime = a.expiresAt ? new Date(a.expiresAt).getTime() : Number.POSITIVE_INFINITY;
    const bTime = b.expiresAt ? new Date(b.expiresAt).getTime() : Number.POSITIVE_INFINITY;
    if (aTime !== bTime) return aTime - bTime;
    return new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime();
  });
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="text-[12px] text-ink-soft">{label}</dt>
      <dd className="text-right text-[13px] font-medium">{children}</dd>
    </div>
  );
}

export default function ProductDetailPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  const sync = useSync();
  const { can } = useAuth();
  const { t, category } = useI18n();
  const resource = useResource<ProductDetailResponse>(id ? `/api/products/${id}` : null, () =>
    api.product(id),
  );
  const [sheet, setSheet] = useState<{ open: boolean; mode: MovementMode }>({
    open: false,
    mode: "issue",
  });
  const [editOpen, setEditOpen] = useState(false);

  const currency = sync.catalog?.settings.currency ?? "PHP";
  const catalogProduct = sync.catalog?.products.find((entry) => entry.id === id) ?? null;
  const product: Product | null = resource.data?.product ?? catalogProduct;
  const lots = useMemo(() => {
    const source =
      resource.data?.lots ?? sync.catalog?.lots.filter((lot) => lot.productId === id) ?? [];
    return sortFefo(source);
  }, [resource.data?.lots, sync.catalog?.lots, id]);
  const movements = resource.data?.movements ?? [];
  const usingCatalog = !resource.data && product !== null;

  function openSheet(mode: MovementMode) {
    setSheet({ open: true, mode });
  }

  return (
    <PageEnter>
      <Link
        href="/inventory"
        className="mb-4 inline-flex items-center gap-1 text-[12.5px] font-medium text-ink-soft transition-colors hover:text-leaf"
      >
        <ChevronLeft size={15} strokeWidth={1.9} />
        Inventory
      </Link>

      {!product && resource.loading ? <PageSkeleton /> : null}

      {!product && !resource.loading ? (
        <ErrorPanel
          title="Product not available"
          message={
            resource.error ??
            "This product could not be found in the ledger. It may have been removed, or the reference is wrong."
          }
          onRetry={resource.refresh}
          action={
            <Link href="/inventory">
              <Button variant="secondary" size="sm">
                Back to inventory
              </Button>
            </Link>
          }
        />
      ) : null}

      {product ? (
        <>
          <PageHeader
            eyebrow={`${category(product.category)} · ${product.sku}`}
            title={product.name}
            description={t("inventory.description")}
            actions={
              <>
                {can("manage_catalog") ? (
                  <Button variant="ghost" onClick={() => setEditOpen(true)}>
                    <Pencil size={15} strokeWidth={1.8} />
                    {t("common.edit")}
                  </Button>
                ) : null}
                {can("record_movements") ? (
                  <>
                    <Button variant="secondary" onClick={() => openSheet("issue")}>
                      <ClipboardList size={15} strokeWidth={1.8} />
                      {t("movements.issue")}
                    </Button>
                    <Button variant="danger" onClick={() => openSheet("waste")}>
                      <Trash2 size={15} strokeWidth={1.8} />
                      {t("movements.waste")}
                    </Button>
                    <Button variant="secondary" onClick={() => openSheet("adjust")}>
                      <SlidersHorizontal size={15} strokeWidth={1.8} />
                      {t("movements.adjust")}
                    </Button>
                  </>
                ) : null}
              </>
            }
          />

          <ProductSheet
            open={editOpen}
            product={product}
            categories={Array.from(
              new Set([
                product.category,
                ...(sync.catalog?.products ?? []).map((entry) => entry.category),
              ]),
            ).sort()}
            onClose={() => setEditOpen(false)}
            onSaved={() => {
              void resource.refresh();
              void sync.refreshCatalog();
            }}
          />

          {usingCatalog ? (
            <p className="mt-3 border border-carrot/25 bg-carrot/10 px-3 py-2 text-[12px] text-ink-soft">
              Offline view from the cached catalog. Movement history needs a sync.
            </p>
          ) : null}

          <div className="mt-7 grid gap-9 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="space-y-8">
              <Section eyebrow="On hand" title="Stock">
                <div className="flex items-end justify-between gap-4">
                  <div className="font-display text-[clamp(34px,5vw,48px)] leading-none tracking-[-0.03em]">
                    {formatQty(product.stockMilli, product.unit)}
                  </div>
                  <StatusBadge status={product.status} />
                </div>
                <StockBar
                  value={product.stockMilli}
                  max={Math.max(product.reorderPointMilli * 2, product.stockMilli, 1)}
                  status={product.status}
                  className="mt-3"
                />
                {product.status !== "ok" ? (
                  <p className="mt-2 text-[12px] text-beet">
                    {product.status === "out"
                      ? "No stock left. Receive a new lot or adjust after counting."
                      : "Below the reorder point. Plan the next delivery."}
                  </p>
                ) : null}

                <dl className="mt-5 divide-y divide-line/70 border-t border-line">
                  <Fact label="Value">
                    <span className="num">{formatMoney(product.valueCentavos, currency)}</span>
                  </Fact>
                  <Fact label="Reorder point">
                    {formatQty(product.reorderPointMilli, product.unit)}
                  </Fact>
                  <Fact label="Lots on hand">{product.lotCount}</Fact>
                  <Fact label="Nearest expiry">
                    {product.nearestExpiry ? expiryLabel(product.nearestExpiry) : "No expiry"}
                  </Fact>
                  <Fact label="Shelf life">
                    {product.shelfLifeDays > 0 ? `${product.shelfLifeDays} days` : "Not set"}
                  </Fact>
                  <Fact label="Barcode">
                    <span className="num">{product.barcode ?? "—"}</span>
                  </Fact>
                  <Fact label="Default cost">
                    <span className="num">
                      {formatMoney(product.defaultCostCentavos, currency)} /{" "}
                      {unitLabel(product.unit)}
                    </span>
                  </Fact>
                </dl>
              </Section>

              <Section eyebrow="Record" title="Quick actions">
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => openSheet("issue")}>
                    Issue stock
                  </Button>
                  <Button variant="danger" onClick={() => openSheet("waste")}>
                    Record waste
                  </Button>
                  <Button variant="secondary" onClick={() => openSheet("adjust")}>
                    Adjust after count
                  </Button>
                </div>
                <p className="mt-3 max-w-[56ch] text-[12px] leading-relaxed text-ink-soft">
                  Issue and waste are checked against the last synced stock, then checked again by
                  the server. Offline records queue on this device and sync exactly once.
                </p>
              </Section>
            </div>

            <div className="space-y-8">
              <Section eyebrow="First expiry first out" title="Lots">
                {lots.length === 0 ? (
                  <EmptyPanel
                    icon={PackageOpen}
                    title="No lots on hand"
                    description="Receive a delivery to create the first lot and its unit cost."
                  />
                ) : (
                  <StaggerList key={`lots-${lots.length}`}>
                    {lots.map((lot) => {
                      const days = lot.expiresAt
                        ? Math.ceil(
                            (new Date(lot.expiresAt).getTime() - Date.now()) /
                              (24 * 60 * 60 * 1000),
                          )
                        : null;
                      return (
                        <div key={lot.id} className="border-b border-line/70 py-3 last:border-0">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-soft">
                              {lot.lotCode}
                            </span>
                            <span className="num text-[13px] font-medium">
                              {formatQty(lot.stockMilli, product.unit)}
                            </span>
                          </div>
                          <div className="mt-1 flex items-baseline justify-between gap-3 text-[11.5px] text-ink-soft">
                            <span className="min-w-0 truncate">
                              {lot.supplierName ?? "No supplier"} · received{" "}
                              {formatDateShort(lot.receivedAt)}
                            </span>
                            <span
                              className={
                                days !== null && days <= 3 ? "shrink-0 text-beet" : "shrink-0"
                              }
                            >
                              {expiryLabel(lot.expiresAt)}
                            </span>
                          </div>
                          <div className="mt-1 flex items-baseline justify-between gap-3 text-[11px] text-ink-soft">
                            <span className="num">
                              @ {formatMoney(lot.unitCostCentavos, currency)}/
                              {unitLabel(product.unit)}
                            </span>
                            <span className="num">{formatMoney(lot.valueCentavos, currency)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </StaggerList>
                )}
              </Section>

              <Section eyebrow="Newest first" title="Movement history">
                {movements.length === 0 ? (
                  <EmptyPanel
                    icon={ClipboardList}
                    title="No movements recorded"
                    description="Receives, issues, waste and adjustments for this product will be listed here."
                  />
                ) : (
                  <StaggerList key={`history-${movements.length}`}>
                    {movements.slice(0, 40).map((movement) => (
                      <MovementRow
                        key={movement.id}
                        movement={movement}
                        unit={product.unit}
                        currency={currency}
                        showProduct={false}
                        compact
                      />
                    ))}
                  </StaggerList>
                )}
              </Section>
            </div>
          </div>

          <MovementSheet
            open={sheet.open}
            onClose={() => setSheet((current) => ({ ...current, open: false }))}
            product={product}
            lots={lots}
            defaultMode={sheet.mode}
            onRecorded={resource.refresh}
          />
        </>
      ) : null}
    </PageEnter>
  );
}
