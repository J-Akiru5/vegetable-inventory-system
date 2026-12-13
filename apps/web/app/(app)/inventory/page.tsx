"use client";

import { Button, cn, EmptyState, Select } from "@vis/ui";
import {
  ArrowDownToLine,
  ChevronDown,
  Download,
  PackageOpen,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  InventoryFilterSheet,
  type InventorySort,
  type InventoryStatus,
  parseSort,
} from "@/components/data/inventory-filters";
import { ProductRow } from "@/components/data/product-row";
import { ProductSheet } from "@/components/data/product-sheet";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { EmptyPanel, ErrorPanel, RowsSkeleton } from "@/components/ui/feedback";
import { PageEnter, StaggerList } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/page-header";
import { PaginationControl } from "@/components/ui/pagination";
import { api, describeError } from "@/lib/client/api";
import { downloadCsv } from "@/lib/client/csv";
import { formatMoney, formatQty } from "@/lib/client/format";
import type { Product, ProductsResponse } from "@/lib/client/types";
import { useDebouncedValue } from "@/lib/client/use-debounced-value";
import { usePaginationParams, useUrlParam } from "@/lib/client/use-pagination";
import { useResource } from "@/lib/client/use-resource";
import { useSync } from "@/lib/offline/sync";

type StatusFilter = InventoryStatus;

const STATUS_OPTIONS: {
  value: "all" | "low" | "out";
  key: "common.all" | "common.low" | "common.out";
}[] = [
  { value: "all", key: "common.all" },
  { value: "low", key: "common.low" },
  { value: "out", key: "common.out" },
];

function parseStatus(value: string): StatusFilter {
  return value === "low" || value === "out" || value === "ok" ? value : "all";
}

/**
 * Orders the products already on screen. The API has no sort contract, so this
 * never claims more than a page sort; the sheet says so when the page is partial.
 */
function sortProducts(products: Product[], sort: InventorySort, locale: string): Product[] {
  if (sort === "default") return products;
  const list = [...products];
  if (sort === "name") {
    list.sort((a, b) => a.name.localeCompare(b.name, locale));
  } else if (sort === "stock") {
    list.sort((a, b) => a.stockMilli - b.stockMilli);
  } else if (sort === "value") {
    list.sort((a, b) => b.valueCentavos - a.valueCentavos);
  } else {
    const time = (product: Product) =>
      product.nearestExpiry ? new Date(product.nearestExpiry).getTime() : Number.POSITIVE_INFINITY;
    list.sort((a, b) => time(a) - time(b));
  }
  return list;
}

export default function InventoryPage() {
  const sync = useSync();
  const { can } = useAuth();
  const { t, category: categoryName, locale } = useI18n();
  const [search, setSearch] = useUrlParam("q", "");
  const [category, setCategory] = useUrlParam("category", "all");
  const [rawStatus, setRawStatus] = useUrlParam("status", "all");
  const [rawSort, setRawSort] = useUrlParam("sort", "default");
  const status = parseStatus(rawStatus);
  const sort = parseSort(rawSort);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const debouncedSearch = useDebouncedValue(search, 250);
  const { page, pageSize, setPage, setPageSize } = usePaginationParams();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const serverQuery = debouncedSearch.trim();
  const key = `/api/products?q=${encodeURIComponent(serverQuery)}&category=${encodeURIComponent(
    category,
  )}&status=${status}&page=${page}&pageSize=${pageSize}`;
  const resource = useResource<ProductsResponse>(key, () =>
    api.products({
      q: serverQuery || undefined,
      category: category !== "all" ? category : undefined,
      status,
      page,
      pageSize,
    }),
  );

  const currency = sync.catalog?.settings.currency ?? "PHP";
  const [productSheet, setProductSheet] = useState<{ open: boolean; product: Product | null }>({
    open: false,
    product: null,
  });

  const liveProducts = resource.data?.products ?? [];
  const pagination = resource.data?.pagination ?? null;
  const catalogProducts = sync.catalog?.products ?? [];
  const fromCatalog =
    !resource.data &&
    (sync.online === false || Boolean(resource.error)) &&
    catalogProducts.length > 0;

  // Offline fallback only: the complete cached catalog is filtered locally
  // because there is no server to paginate. Online views always use the API.
  const offlineProducts = useMemo(() => {
    if (resource.data || !fromCatalog) return [];
    const query = search.trim().toLowerCase();
    return catalogProducts.filter((product) => {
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
  }, [resource.data, fromCatalog, catalogProducts, search, category, status]);

  const products: Product[] = resource.data ? liveProducts : offlineProducts;
  const orderedProducts = useMemo(
    () => sortProducts(products, sort, locale),
    [products, sort, locale],
  );
  const total = pagination?.total ?? products.length;
  const filteredValueCentavos =
    resource.data?.filteredValueCentavos ??
    products.reduce((sum, product) => sum + product.valueCentavos, 0);
  const categories =
    resource.data?.categories ??
    Array.from(new Set(catalogProducts.map((product) => product.category))).sort();

  const filtersActive = search.trim() !== "" || category !== "all" || status !== "all";
  const controlsActive = filtersActive || sort !== "default";
  const activeFilterCount =
    (search.trim() !== "" ? 1 : 0) +
    (category !== "all" ? 1 : 0) +
    (status !== "all" ? 1 : 0) +
    (sort !== "default" ? 1 : 0);

  function changeSearch(next: string) {
    setSearch(next);
    setPage(1);
  }

  function changeCategory(next: string) {
    setCategory(next);
    setPage(1);
  }

  function changeStatus(next: StatusFilter) {
    setRawStatus(next);
    setPage(1);
  }

  function changeSort(next: InventorySort) {
    setRawSort(next);
    setPage(1);
  }

  function clearFilters() {
    setSearch("");
    setCategory("all");
    setRawStatus("all");
    setRawSort("default");
    setPage(1);
  }

  async function exportCsv() {
    setExporting(true);
    setExportError("");
    try {
      const result = await api.products({
        q: search.trim() || undefined,
        category: category !== "all" ? category : undefined,
        status,
        all: true,
      });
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
        result.products.map((product) => [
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
    } catch (caught) {
      setExportError(describeError(caught));
    } finally {
      setExporting(false);
    }
  }

  const hasRows = products.length > 0 || total > 0;

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("inventory.eyebrow")}
        title={t("inventory.title")}
        description={
          hasRows
            ? `${t(filtersActive ? "inventory.countFiltered" : "inventory.count", {
                count: total,
              })} · ${formatMoney(filteredValueCentavos, currency)}`
            : t("inventory.description")
        }
        actions={
          <>
            {can("manage_catalog") ? (
              <Button
                variant="secondary"
                data-assistant-target="new-product"
                onClick={() => setProductSheet({ open: true, product: null })}
                className="h-12 lg:h-10"
              >
                <Plus size={15} strokeWidth={2} />
                {t("inventory.addProduct")}
              </Button>
            ) : null}
            {/* On phones the Receive FAB owns this action. */}
            {can("record_movements") ? (
              <Link
                href="/receive"
                data-assistant-target="receive-stock"
                className="hidden lg:block"
              >
                <Button>
                  <ArrowDownToLine size={15} strokeWidth={1.9} />
                  {t("inventory.receiveStock")}
                </Button>
              </Link>
            ) : null}
          </>
        }
      />

      <InventoryFilterSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        categories={categories}
        category={category}
        status={status}
        sort={sort}
        onCategory={changeCategory}
        onStatus={changeStatus}
        onSort={changeSort}
        onClear={clearFilters}
        onExport={() => void exportCsv()}
        exporting={exporting}
        resultCount={total}
        pageCount={products.length}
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
          Offline view from the cached catalog. Stock figures are the last synced values, and the
          list is not server-paginated until the connection returns.
        </p>
      ) : null}

      {/* Compact width: a Material search bar and a filter sheet. */}
      <div className="mt-5 lg:hidden">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              size={18}
              strokeWidth={1.9}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => changeSearch(event.target.value)}
              placeholder={t("inventory.searchPlaceholder")}
              aria-label={t("inventory.searchPlaceholder")}
              enterKeyHint="search"
              className="h-12 w-full rounded-full border border-line-strong bg-raised pl-11 pr-11 text-[15px] text-ink placeholder:text-muted focus:border-leaf focus:outline-none focus:ring-1 focus:ring-leaf/20"
            />
            {search ? (
              <button
                type="button"
                onClick={() => changeSearch("")}
                aria-label={t("inventory.clear")}
                className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-ink-soft"
              >
                <X size={16} />
              </button>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            aria-haspopup="dialog"
            className="m3-state flex h-12 shrink-0 items-center gap-2 rounded-full border border-line bg-raised px-4 text-[14px] font-semibold text-ink"
          >
            <SlidersHorizontal size={16} strokeWidth={1.9} aria-hidden="true" />
            {t("mobile.filters")}
            {activeFilterCount > 0 ? (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-leaf px-1 font-mono text-[11px] leading-none text-[color:var(--btn-primary-text)]">
                {activeFilterCount}
              </span>
            ) : null}
          </button>
        </div>

        {controlsActive ? (
          <div className="no-scrollbar mt-1.5 flex min-h-12 items-center gap-1.5 overflow-x-auto">
            <span className="sr-only">{t("mobile.activeFilters")}</span>
            {search.trim() ? (
              <span className="m3-chip inline-flex h-8 shrink-0 items-center px-3 text-[13px] font-medium text-ink">
                “{search.trim()}”
              </span>
            ) : null}
            {category !== "all" ? (
              <span
                data-selected="true"
                className="m3-chip inline-flex h-8 shrink-0 items-center px-3 text-[13px] font-medium"
              >
                {categoryName(category)}
              </span>
            ) : null}
            {status !== "all" ? (
              <span
                data-selected="true"
                className="m3-chip inline-flex h-8 shrink-0 items-center px-3 text-[13px] font-medium"
              >
                {status === "low" ? t("common.low") : t("common.out")}
              </span>
            ) : null}
            {sort !== "default" ? (
              <span
                data-selected="true"
                className="m3-chip inline-flex h-8 shrink-0 items-center px-3 text-[13px] font-medium"
              >
                {sort === "name"
                  ? t("mobile.sortName")
                  : sort === "stock"
                    ? t("mobile.sortStock")
                    : sort === "expiry"
                      ? t("mobile.sortExpiry")
                      : t("mobile.sortValue")}
              </span>
            ) : null}
            <button
              type="button"
              onClick={clearFilters}
              className="flex h-12 shrink-0 items-center px-2 text-[13px] font-semibold text-leaf"
            >
              {t("mobile.clearAll")}
            </button>
          </div>
        ) : null}
      </div>

      {/* Desktop keeps the inline ledger controls unchanged. */}
      <div className="mt-5 hidden flex-col gap-2.5 lg:flex lg:flex-row lg:items-center">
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
            onChange={(event) => changeSearch(event.target.value)}
            placeholder={t("inventory.searchPlaceholder")}
            aria-label={t("inventory.searchPlaceholder")}
            className="h-10 w-full rounded border border-line-strong bg-raised pl-9 pr-8 text-sm text-ink placeholder:text-muted focus:border-leaf focus:outline-none focus:ring-1 focus:ring-leaf/20"
          />
          {search ? (
            <button
              type="button"
              onClick={() => changeSearch("")}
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
              onChange={(event) => changeCategory(event.target.value)}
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
                onClick={() => changeStatus(option.value)}
                className={cn(
                  "h-8 rounded-sm px-3 text-[14px] font-semibold transition-colors",
                  status === option.value ? "bg-leaf text-paper" : "text-ink-soft hover:bg-paper",
                )}
              >
                {t(option.key)}
              </button>
            ))}
          </fieldset>

          {controlsActive ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              {t("inventory.clear")}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void exportCsv()}
            disabled={exporting}
            className="ml-auto"
          >
            <Download size={14} strokeWidth={1.8} />
            {exporting ? t("common.loading") : t("common.exportCsv")}
          </Button>
        </div>
      </div>

      {exportError ? (
        <p
          role="alert"
          className="mt-3 border border-beet/25 bg-beet/5 px-3 py-2 text-[12px] text-beet"
        >
          {exportError}
        </p>
      ) : null}

      {!resource.data && resource.error && products.length === 0 && !fromCatalog ? (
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

      {products.length === 0 &&
      total === 0 &&
      !resource.loading &&
      (!resource.error || fromCatalog) ? (
        <div className="mt-6">
          {filtersActive || fromCatalog ? (
            <EmptyPanel
              title={t("inventory.empty")}
              description={t("inventory.emptyBody")}
              action={
                <Button variant="secondary" size="sm" onClick={clearFilters}>
                  {t("inventory.clear")}
                </Button>
              }
            />
          ) : (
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
          )}
        </div>
      ) : null}

      {hasRows ? (
        <div className="mt-6">
          <div className="hidden grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)_170px_120px_110px] gap-4 border-b border-line px-0 py-2 font-mono text-[11.5px] uppercase tracking-[0.14em] text-ink-soft lg:grid">
            <span>{t("inventory.product")}</span>
            <span>{t("inventory.category")}</span>
            <span>{t("nav.stock")}</span>
            <span>{t("inventory.expiry")}</span>
            <span className="text-right">{t("inventory.value")}</span>
          </div>

          {products.length === 0 ? (
            <div className="mt-4">
              {pagination ? (
                <PaginationControl
                  pagination={pagination}
                  onPageChange={setPage}
                  onPageSizeChange={setPageSize}
                  disabled={resource.loading}
                />
              ) : null}
            </div>
          ) : (
            <>
              <StaggerList
                key={`${serverQuery}-${category}-${status}-${sort}-${page}-${orderedProducts.length}`}
              >
                {orderedProducts.map((product) => (
                  <ProductRow key={product.id} product={product} currency={currency} />
                ))}
              </StaggerList>
              {pagination ? (
                <PaginationControl
                  pagination={pagination}
                  onPageChange={setPage}
                  onPageSizeChange={setPageSize}
                  disabled={resource.loading}
                />
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </PageEnter>
  );
}
