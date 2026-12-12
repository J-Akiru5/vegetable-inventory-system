"use client";

import { Button, cn, EmptyState, Select } from "@vis/ui";
import { ArrowDownToLine, ChevronDown, Download, PackageOpen, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ProductRow } from "@/components/data/product-row";
import { ProductSheet } from "@/components/data/product-sheet";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { EmptyPanel, ErrorPanel, RowsSkeleton } from "@/components/ui/feedback";
import { PageEnter, StaggerList } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/page-header";
import { api } from "@/lib/client/api";
import { downloadCsv } from "@/lib/client/csv";
import { formatMoney, formatQty } from "@/lib/client/format";
import type { Product, ProductsResponse } from "@/lib/client/types";
import { useResource } from "@/lib/client/use-resource";
import { useSync } from "@/lib/offline/sync";

type StatusFilter = "all" | "low" | "out" | "ok";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "low", label: "Low" },
  { value: "out", label: "Out" },
];

export default function InventoryPage() {
  const sync = useSync();
  const { can } = useAuth();
  const { t, category: categoryName } = useI18n();
  const resource = useResource<ProductsResponse>("/api/products", () => api.products());
  const currency = sync.catalog?.settings.currency ?? "PHP";

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [productSheet, setProductSheet] = useState<{ open: boolean; product: Product | null }>({
    open: false,
    product: null,
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialQuery = params.get("q");
    const initialStatus = params.get("status");
    if (initialQuery) setSearch(initialQuery);
    if (initialStatus === "low" || initialStatus === "out" || initialStatus === "ok") {
      setStatus(initialStatus);
    }
  }, []);

  const products: Product[] = resource.data?.products ?? sync.catalog?.products ?? [];
  const fromCatalog = !resource.data && products.length > 0;
  const categories = Array.from(new Set(products.map((product) => product.category))).sort();

  const query = search.trim().toLowerCase();
  const filtered = products.filter((product) => {
    if (
      query &&
      !product.name.toLowerCase().includes(query) &&
      !product.sku.toLowerCase().includes(query) &&
      !(product.barcode ?? "").toLowerCase().includes(query)
    ) {
      return false;
    }
    if (category !== "all" && product.category !== category) return false;
    if (status !== "all" && product.status !== status) return false;
    return true;
  });

  const stockValue = filtered.reduce((sum, product) => sum + product.valueCentavos, 0);
  const filtersActive = query !== "" || category !== "all" || status !== "all";

  function clearFilters() {
    setSearch("");
    setCategory("all");
    setStatus("all");
  }

  function exportCsv() {
    downloadCsv(
      `inventory-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Name",
        "SKU",
        "Barcode",
        "Category",
        "Unit",
        "Stock",
        "Stock (milli)",
        "Reorder point",
        "Value (PHP)",
        "Status",
      ],
      filtered.map((product) => [
        product.name,
        product.sku,
        product.barcode,
        product.category,
        product.unit,
        formatQty(product.stockMilli, product.unit, { withUnit: false }),
        product.stockMilli,
        formatQty(product.reorderPointMilli, product.unit, { withUnit: false }),
        (product.valueCentavos / 100).toFixed(2),
        product.status,
      ]),
    );
  }

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("inventory.eyebrow")}
        title={t("inventory.title")}
        description={
          products.length > 0
            ? `${filtered.length} / ${products.length} · ${formatMoney(stockValue, currency)}`
            : t("inventory.description")
        }
        actions={
          <>
            {can("manage_catalog") ? (
              <Button
                variant="secondary"
                data-assistant-target="new-product"
                onClick={() => setProductSheet({ open: true, product: null })}
              >
                <Plus size={15} strokeWidth={2} />
                {t("inventory.addProduct")}
              </Button>
            ) : null}
            {can("record_movements") ? (
              <Link href="/receive" data-assistant-target="receive-stock">
                <Button>
                  <ArrowDownToLine size={15} strokeWidth={1.9} />
                  {t("inventory.receiveStock")}
                </Button>
              </Link>
            ) : null}
          </>
        }
      />

      <ProductSheet
        open={productSheet.open}
        product={productSheet.product}
        categories={categories}
        onClose={() => setProductSheet({ open: false, product: null })}
        onSaved={() => {
          void resource.refresh();
          void sync.refreshCatalog();
        }}
      />

      {fromCatalog ? (
        <p className="mt-3 border border-carrot/25 bg-carrot/10 px-3 py-2 text-[14px] text-ink-soft">
          Offline view from the cached catalog. Stock figures are the last synced values.
        </p>
      ) : null}

      <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-xs">
          <Search
            size={15}
            strokeWidth={1.8}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("inventory.searchPlaceholder")}
            aria-label={t("inventory.searchPlaceholder")}
            className="h-10 w-full rounded border border-line-strong bg-raised pl-9 pr-8 text-sm text-ink placeholder:text-muted focus:border-leaf focus:outline-none focus:ring-1 focus:ring-leaf/20"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-ink-soft hover:bg-paper"
            >
              <X size={14} />
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-label="Filter by category"
              className="h-10 w-40 pr-8"
            >
              <option value="all">{t("common.all")}</option>
              {categories.map((entry) => (
                <option key={entry} value={entry}>
                  {categoryName(entry)}
                </option>
              ))}
            </Select>
            <ChevronDown
              size={14}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-soft"
              aria-hidden="true"
            />
          </div>

          <fieldset className="flex rounded border border-line bg-raised p-0.5">
            <legend className="sr-only">Stock status</legend>
            {STATUS_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={status === option.value}
                onClick={() => setStatus(option.value)}
                className={cn(
                  "h-8 rounded-sm px-3 text-[14px] font-semibold transition-colors",
                  status === option.value ? "bg-leaf text-paper" : "text-ink-soft hover:bg-paper",
                )}
              >
                {option.label}
              </button>
            ))}
          </fieldset>

          {filtersActive ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              {t("inventory.clear")}
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={exportCsv} className="ml-auto">
            <Download size={14} strokeWidth={1.8} />
            {t("common.exportCsv")}
          </Button>
        </div>
      </div>

      {!resource.data && resource.error && products.length === 0 ? (
        <div className="mt-6">
          <ErrorPanel
            title="Inventory did not load"
            message={resource.error}
            onRetry={resource.refresh}
          />
        </div>
      ) : null}

      {products.length === 0 && resource.loading ? (
        <RowsSkeleton rows={6} className="mt-6" />
      ) : null}

      {products.length === 0 && !resource.loading && !resource.error ? (
        <div className="mt-6">
          <EmptyState
            icon={PackageOpen}
            title={t("reorder.empty")}
            description={t("dashboard.noStockBody")}
            action={
              can("record_movements") ? (
                <Link href="/receive" data-assistant-target="receive-stock">
                  <Button>{t("inventory.receiveStock")}</Button>
                </Link>
              ) : undefined
            }
          />
        </div>
      ) : null}

      {products.length > 0 ? (
        <div className="mt-6">
          <div className="hidden grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)_170px_120px_110px] gap-4 border-b border-line px-0 py-2 font-mono text-[11.5px] uppercase tracking-[0.14em] text-ink-soft lg:grid">
            <span>{t("inventory.product")}</span>
            <span>{t("inventory.category")}</span>
            <span>{t("nav.stock")}</span>
            <span>{t("inventory.expiry")}</span>
            <span className="text-right">{t("inventory.value")}</span>
          </div>

          {filtered.length === 0 ? (
            <div className="mt-4">
              <EmptyPanel
                title={t("inventory.empty")}
                description={t("inventory.emptyBody")}
                action={
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    {t("inventory.clear")}
                  </Button>
                }
              />
            </div>
          ) : (
            <StaggerList key={`${query}-${category}-${status}-${filtered.length}`}>
              {filtered.map((product) => (
                <ProductRow key={product.id} product={product} currency={currency} />
              ))}
            </StaggerList>
          )}
        </div>
      ) : null}
    </PageEnter>
  );
}
