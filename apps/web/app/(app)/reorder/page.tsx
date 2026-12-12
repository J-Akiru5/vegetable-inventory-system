"use client";

import { Button, EmptyState, StockBar } from "@vis/ui";
import { ArrowDownToLine, ClipboardCopy, Download, ShoppingBasket } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusBadge } from "@/components/ui/badges";
import { EmptyPanel, ErrorPanel, RowsSkeleton } from "@/components/ui/feedback";
import { PageEnter, StaggerList } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { api } from "@/lib/client/api";
import { downloadCsv } from "@/lib/client/csv";
import { formatMoney, formatQty } from "@/lib/client/format";
import type { Product, ProductsResponse } from "@/lib/client/types";
import { useResource } from "@/lib/client/use-resource";
import { useSync } from "@/lib/offline/sync";

interface ReorderRow {
  product: Product;
  suggestedMilli: number;
  supplier: string | null;
  unitCostCentavos: number;
  estimatedCentavos: number;
}

export default function ReorderPage() {
  const sync = useSync();
  const resource = useResource<ProductsResponse>("/api/products", () => api.products());
  const [copied, setCopied] = useState(false);

  const products = resource.data?.products ?? sync.catalog?.products ?? [];
  const currency = sync.catalog?.settings.currency ?? "PHP";

  const rows = useMemo<ReorderRow[]>(() => {
    return products
      .filter((product) => product.status !== "ok")
      .map((product) => {
        const lots = (sync.catalog?.lots ?? [])
          .filter((lot) => lot.productId === product.id)
          .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
        const latest = lots[0];
        const target = Math.max(product.reorderPointMilli * 2, product.reorderPointMilli);
        const suggestedMilli = Math.max(0, target - product.stockMilli);
        const unitCostCentavos = latest?.unitCostCentavos ?? product.defaultCostCentavos;
        return {
          product,
          suggestedMilli,
          supplier: latest?.supplierName ?? null,
          unitCostCentavos,
          estimatedCentavos: Math.round((suggestedMilli * unitCostCentavos) / 1000),
        };
      })
      .sort((a, b) => b.estimatedCentavos - a.estimatedCentavos);
  }, [products, sync.catalog?.lots]);

  const totalCentavos = rows.reduce((sum, row) => sum + row.estimatedCentavos, 0);

  function exportCsv() {
    downloadCsv(
      `reorder-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Product",
        "SKU",
        "Barcode",
        "Category",
        "Unit",
        "Stock",
        "Reorder point",
        "Suggested order",
        "Supplier",
        "Estimated unit cost (PHP)",
        "Estimated cost (PHP)",
      ],
      rows.map((row) => [
        row.product.name,
        row.product.sku,
        row.product.barcode,
        row.product.category,
        row.product.unit,
        formatQty(row.product.stockMilli, row.product.unit, { withUnit: false }),
        formatQty(row.product.reorderPointMilli, row.product.unit, { withUnit: false }),
        formatQty(row.suggestedMilli, row.product.unit, { withUnit: false }),
        row.supplier,
        (row.unitCostCentavos / 100).toFixed(2),
        (row.estimatedCentavos / 100).toFixed(2),
      ]),
    );
  }

  async function copyList() {
    const text = rows
      .map(
        (row) =>
          `${row.product.name}: ${formatQty(row.suggestedMilli, row.product.unit)}${
            row.supplier ? ` from ${row.supplier}` : ""
          }`,
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <PageEnter>
      <PageHeader
        eyebrow="Reorder"
        title="What to buy next"
        description="Products at or below their reorder point, with a suggested order that refills to twice the threshold. Supplier and cost come from the most recent lot."
        actions={
          <>
            {rows.length > 0 ? (
              <Button variant="secondary" onClick={() => void copyList()}>
                <ClipboardCopy size={15} strokeWidth={1.8} />
                {copied ? "Copied" : "Copy list"}
              </Button>
            ) : null}
            <Link href="/receive">
              <Button>
                <ArrowDownToLine size={15} strokeWidth={1.9} />
                Receive stock
              </Button>
            </Link>
          </>
        }
      />

      {resource.loading && products.length === 0 ? (
        <RowsSkeleton rows={5} className="mt-6" />
      ) : null}
      {resource.error && products.length === 0 ? (
        <div className="mt-6">
          <ErrorPanel
            title="The reorder list did not load"
            message={resource.error}
            onRetry={resource.refresh}
          />
        </div>
      ) : null}

      {!resource.loading && rows.length === 0 ? (
        <div className="mt-6">
          {products.length === 0 ? (
            <EmptyState
              icon={ShoppingBasket}
              title="No catalog yet"
              description="Add products and receive a first lot; the reorder list will appear here."
              action={
                <Link href="/inventory">
                  <Button variant="secondary">Open inventory</Button>
                </Link>
              }
            />
          ) : (
            <EmptyPanel
              title="Nothing to reorder"
              description="Every product is above its reorder point. The next delivery can wait."
            />
          )}
        </div>
      ) : null}

      {rows.length > 0 ? (
        <div className="mt-6 space-y-8">
          <div className="grid gap-5 border-y border-line py-4 sm:grid-cols-3">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                Products to buy
              </div>
              <div className="num mt-1 text-2xl">{rows.length}</div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                Estimated cost
              </div>
              <div className="num mt-1 text-2xl">{formatMoney(totalCentavos, currency)}</div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                Suggested refill
              </div>
              <div className="mt-1 text-[12.5px] text-ink-soft">
                Target = 2 × reorder point, so the next delivery covers a full cycle.
              </div>
            </div>
          </div>

          <Section
            eyebrow="Purchase plan"
            title="Order list"
            action={
              <Button variant="ghost" size="sm" onClick={exportCsv}>
                <Download size={14} strokeWidth={1.8} />
                Export CSV
              </Button>
            }
          >
            <StaggerList key={`reorder-${rows.length}-${totalCentavos}`}>
              {rows.map((row) => (
                <div
                  key={row.product.id}
                  className="grid gap-3 border-b border-line/70 py-4 last:border-0 sm:grid-cols-[1.4fr_1fr_0.8fr_0.8fr] sm:items-center"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/inventory/${row.product.id}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {row.product.name}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-ink-soft">
                      <span className="num">{row.product.sku}</span>
                      <StatusBadge status={row.product.status} />
                      {row.product.barcode ? (
                        <span className="num text-muted">{row.product.barcode}</span>
                      ) : null}
                    </div>
                    <StockBar
                      value={row.product.stockMilli}
                      max={Math.max(row.product.reorderPointMilli * 2, 1)}
                      status={row.product.status}
                      className="mt-2 sm:hidden"
                    />
                  </div>
                  <div>
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted">
                      Suggested
                    </div>
                    <div className="num mt-0.5 text-[15px] font-medium text-leaf">
                      {formatQty(row.suggestedMilli, row.product.unit)}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      stock {formatQty(row.product.stockMilli, row.product.unit)}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted">
                      Supplier
                    </div>
                    <div className="mt-0.5 text-[12.5px] text-ink-soft">
                      {row.supplier ?? "No lot supplier"}
                    </div>
                  </div>
                  <div className="sm:text-right">
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted">
                      Est. cost
                    </div>
                    <div className="num mt-0.5 text-[14px] font-medium">
                      {formatMoney(row.estimatedCentavos, currency)}
                    </div>
                  </div>
                  <StockBar
                    value={row.product.stockMilli}
                    max={Math.max(row.product.reorderPointMilli * 2, 1)}
                    status={row.product.status}
                    className="hidden sm:col-span-4 sm:block"
                  />
                </div>
              ))}
            </StaggerList>
          </Section>
        </div>
      ) : null}
    </PageEnter>
  );
}
