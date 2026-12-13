"use client";

import { Button, cn, EmptyState, Input, Label, Select } from "@vis/ui";
import { Check, ChevronDown, CircleAlert, CloudOff, PackageOpen, RefreshCw } from "lucide-react";
import Link from "next/link";
import { type SelectHTMLAttributes, useEffect, useMemo, useState } from "react";
import { useI18n } from "@/components/providers/language-provider";
import { ErrorPanel } from "@/components/ui/feedback";
import { PageEnter } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/page-header";
import { api, describeError } from "@/lib/client/api";
import {
  addDaysInput,
  centavosToInput,
  dateInputToIso,
  formatMoney,
  formatQty,
  parseDecimalToMilli,
  parseMoneyToCentavos,
  todayInputValue,
  unitLabel,
} from "@/lib/client/format";
import type { Product, ProductsResponse, Supplier, SuppliersResponse } from "@/lib/client/types";
import { useResource } from "@/lib/client/use-resource";
import { useSync } from "@/lib/offline/sync";

interface Receipt {
  status: "synced" | "queued";
  productId: string;
  productName: string;
  quantityLabel: string;
  lotCode: string;
}

function makeLotCode(productName?: string): string {
  const base = (productName ?? "LOT")
    .replace(/[^A-Za-z]/g, "")
    .slice(0, 3)
    .toUpperCase()
    .padEnd(3, "X");
  const date = todayInputValue().replace(/-/g, "").slice(2);
  const random = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `${base}-${date}-${random}`;
}

function SelectField({
  children,
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { children: React.ReactNode }) {
  return (
    <div className="relative">
      <Select {...props} className={cn("h-11 pr-8", className)}>
        {children}
      </Select>
      <ChevronDown
        size={14}
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-soft"
        aria-hidden="true"
      />
    </div>
  );
}

export default function ReceivePage() {
  const { t } = useI18n();
  const sync = useSync();
  const productsResource = useResource<ProductsResponse>("/api/products?all=1", () =>
    api.products({ all: true }),
  );
  const suppliersResource = useResource<SuppliersResponse>("/api/suppliers", () => api.suppliers());

  const products: Product[] = useMemo(
    () =>
      [...(productsResource.data?.products ?? sync.catalog?.products ?? [])].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    [productsResource.data, sync.catalog],
  );
  const suppliers: Supplier[] = suppliersResource.data?.suppliers ?? sync.catalog?.suppliers ?? [];
  const currency = sync.catalog?.settings.currency ?? "PHP";

  const [productId, setProductId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [lotCode, setLotCode] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [expiry, setExpiry] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState("");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  useEffect(() => {
    setLotCode(makeLotCode());
  }, []);

  const product = products.find((entry) => entry.id === productId) ?? null;

  const quantityMilli = parseDecimalToMilli(quantity);
  const costCentavos = parseMoneyToCentavos(unitCost);
  const estimatedTotal =
    quantityMilli !== null && costCentavos !== null
      ? Math.round((quantityMilli * costCentavos) / 1000)
      : 0;

  function selectProduct(value: string) {
    setProductId(value);
    setErrors((current) => ({ ...current, product: "" }));
    const selected = products.find((entry) => entry.id === value);
    if (selected) {
      setUnitCost(centavosToInput(selected.defaultCostCentavos));
      setExpiry(selected.shelfLifeDays > 0 ? addDaysInput(selected.shelfLifeDays) : "");
      setLotCode(makeLotCode(selected.name));
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setApiError("");
    const nextErrors: Record<string, string> = {};
    if (!product) nextErrors.product = "Choose the product that arrived.";
    if (quantityMilli === null || quantityMilli <= 0) {
      nextErrors.quantity = "Enter a quantity above zero.";
    }
    if (costCentavos === null) nextErrors.unitCost = "Enter the unit cost. Zero is allowed.";
    if (!lotCode.trim()) nextErrors.lotCode = "Give the lot a code, e.g. TOM-1212-A.";
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    if (!product || quantityMilli === null || costCentavos === null) return;

    setErrors({});
    setBusy(true);
    try {
      const result = await sync.submitMovement(
        {
          type: "receive",
          productId: product.id,
          quantityMilli,
          unitCostCentavos: costCentavos,
          idempotencyKey: "",
          lot: {
            lotCode: lotCode.trim(),
            ...(supplierId ? { supplierId } : {}),
            ...(expiry ? { expiresAt: dateInputToIso(expiry) } : {}),
          },
          ...(note.trim() ? { note: note.trim() } : {}),
        },
        product.name,
      );
      setReceipt({
        status: result.status === "queued" ? "queued" : "synced",
        productId: product.id,
        productName: product.name,
        quantityLabel: formatQty(quantityMilli, product.unit),
        lotCode: lotCode.trim(),
      });
      setQuantity("");
      setUnitCost("");
      setExpiry("");
      setNote("");
      setSupplierId("");
      setProductId("");
      setLotCode(makeLotCode());
    } catch (caught) {
      setApiError(describeError(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("receive.eyebrow")}
        title={t("receive.title")}
        description={t("receive.description")}
      />

      {!sync.online ? (
        <p className="mt-3 flex items-center gap-2 border border-carrot/25 bg-carrot/10 px-3 py-2 text-[14px] text-ink-soft">
          <CloudOff size={14} className="shrink-0 text-carrot" />
          Offline — this receive will be saved on this device and sync exactly once when the
          connection returns.
        </p>
      ) : null}

      {receipt ? (
        <div className="mt-4 flex flex-col gap-3 border border-leaf/30 bg-leaf/5 px-4 py-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            {receipt.status === "queued" ? (
              <CloudOff size={20} className="mt-0.5 shrink-0 text-carrot" strokeWidth={1.8} />
            ) : (
              <Check size={20} className="mt-0.5 shrink-0 text-leaf" strokeWidth={2} />
            )}
            <div>
              <h2 className="font-display text-lg leading-tight">
                {receipt.status === "queued" ? "Queued for sync" : "Received"}
              </h2>
              <p className="mt-1 text-[15px] leading-relaxed text-ink-soft">
                {receipt.quantityLabel} of {receipt.productName} · lot {receipt.lotCode}.
                {receipt.status === "queued"
                  ? " It will appear in the ledger once synced."
                  : " The ledger and stock are updated."}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link href={`/inventory/${receipt.productId}`}>
              <Button variant="secondary" size="sm">
                View product
              </Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={() => setReceipt(null)}>
              Dismiss
            </Button>
          </div>
        </div>
      ) : null}

      {products.length === 0 && productsResource.loading ? (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <div className="h-11 animate-pulse rounded bg-ink/10 motion-reduce:animate-none" />
          <div className="h-11 animate-pulse rounded bg-ink/10 motion-reduce:animate-none" />
        </div>
      ) : null}

      {products.length === 0 && !productsResource.loading && !productsResource.error ? (
        <div className="mt-6">
          <EmptyState
            icon={PackageOpen}
            title="No products to receive"
            description="A receive needs a product to belong to. Add a product first (the seed creates twelve), then book the crate in here."
            action={
              <Link href="/inventory">
                <Button variant="secondary">Go to inventory</Button>
              </Link>
            }
          />
        </div>
      ) : null}

      {products.length === 0 && productsResource.error ? (
        <div className="mt-6">
          <ErrorPanel
            title="Products did not load"
            message={productsResource.error}
            onRetry={productsResource.refresh}
          />
        </div>
      ) : null}

      {products.length > 0 ? (
        <div className="mt-6 grid gap-8 pb-16 lg:grid-cols-[1.15fr_0.85fr] lg:pb-0">
          <form id="receive-form" onSubmit={submit} className="space-y-4">
            <div>
              <Label htmlFor="receive-product" hint={t("common.required")}>
                {t("receive.product")}
              </Label>
              <SelectField
                id="receive-product"
                autoFocus
                value={productId}
                onChange={(event) => selectProduct(event.target.value)}
                aria-invalid={Boolean(errors.product)}
              >
                <option value="">Choose a product</option>
                {products.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name} — {entry.sku} ({entry.unit})
                  </option>
                ))}
              </SelectField>
              {errors.product ? (
                <p className="mt-1 text-[13.5px] text-beet">{errors.product}</p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="receive-lot" hint={t("common.required")}>
                  {t("receive.lotCode")}
                </Label>
                <Input
                  id="receive-lot"
                  value={lotCode}
                  onChange={(event) => {
                    setLotCode(event.target.value.toUpperCase());
                    setErrors((current) => ({ ...current, lotCode: "" }));
                  }}
                  placeholder="TOM-1212-A"
                  className="num uppercase"
                  aria-invalid={Boolean(errors.lotCode)}
                />
                {errors.lotCode ? (
                  <p className="mt-1 text-[13.5px] text-beet">{errors.lotCode}</p>
                ) : null}
              </div>
              <div>
                <Label htmlFor="receive-supplier" hint={t("common.optional")}>
                  {t("receive.supplier")}
                </Label>
                <SelectField
                  id="receive-supplier"
                  value={supplierId}
                  onChange={(event) => setSupplierId(event.target.value)}
                >
                  <option value="">No supplier</option>
                  {suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </SelectField>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label
                  htmlFor="receive-quantity"
                  hint={product ? unitLabel(product.unit) : "Quantity"}
                >
                  {t("receive.quantity")}
                </Label>
                <Input
                  id="receive-quantity"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={quantity}
                  onChange={(event) => {
                    setQuantity(event.target.value);
                    setErrors((current) => ({ ...current, quantity: "" }));
                  }}
                  className="num"
                  aria-invalid={Boolean(errors.quantity)}
                />
                {errors.quantity ? (
                  <p className="mt-1 text-[13.5px] text-beet">{errors.quantity}</p>
                ) : null}
              </div>
              <div>
                <Label htmlFor="receive-cost" hint={`Unit cost · ${currency}`}>
                  {t("receive.unitCost")}
                </Label>
                <Input
                  id="receive-cost"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={unitCost}
                  onChange={(event) => {
                    setUnitCost(event.target.value);
                    setErrors((current) => ({ ...current, unitCost: "" }));
                  }}
                  className="num"
                  aria-invalid={Boolean(errors.unitCost)}
                />
                {errors.unitCost ? (
                  <p className="mt-1 text-[13.5px] text-beet">{errors.unitCost}</p>
                ) : null}
              </div>
            </div>

            <div>
              <Label htmlFor="receive-expiry" hint={t("common.optional")}>
                {t("receive.expiry")}
              </Label>
              <Input
                id="receive-expiry"
                type="date"
                value={expiry}
                onChange={(event) => setExpiry(event.target.value)}
                className="num max-w-[220px]"
              />
              {product && product.shelfLifeDays > 0 ? (
                <p className="mt-1 text-[13px] text-ink-soft">
                  Shelf life for {product.name} is {product.shelfLifeDays} days.
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="receive-note" hint={t("common.optional")}>
                {t("receive.note")}
              </Label>
              <textarea
                id="receive-note"
                rows={2}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Delivery reference, condition on arrival…"
                className="w-full rounded border border-line-strong bg-raised px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-leaf focus:outline-none focus:ring-1 focus:ring-leaf/20"
              />
            </div>

            {apiError ? (
              <div
                role="alert"
                className="flex items-start gap-2 border border-beet/30 bg-beet/5 px-3 py-2.5 text-[14.5px] text-beet"
              >
                <CircleAlert size={14} className="mt-0.5 shrink-0" />
                <span>{apiError}</span>
              </div>
            ) : null}

            <div className="hidden items-center gap-2 pt-1 lg:flex">
              <Button type="submit" size="lg" disabled={busy} data-assistant-target="receive-stock">
                {busy ? t("receive.busy") : t("receive.submit")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setProductId("");
                  setSupplierId("");
                  setQuantity("");
                  setUnitCost("");
                  setExpiry("");
                  setNote("");
                  setErrors({});
                  setApiError("");
                  setLotCode(makeLotCode());
                }}
                disabled={busy}
              >
                <RefreshCw size={14} />
                Reset
              </Button>
            </div>
          </form>

          <aside className="self-start border-t border-line pt-4 lg:sticky lg:top-16">
            <p className="font-mono text-[12px] uppercase tracking-[0.16em] text-ink-soft">
              What gets recorded
            </p>
            <div className="mt-3 space-y-0">
              <div className="flex justify-between border-b border-line/70 py-2 text-[14.5px]">
                <span className="text-ink-soft">Product</span>
                <span className="font-medium">{product?.name ?? "—"}</span>
              </div>
              <div className="flex justify-between border-b border-line/70 py-2 text-[14.5px]">
                <span className="text-ink-soft">Lot</span>
                <span className="num">{lotCode || "—"}</span>
              </div>
              <div className="flex justify-between border-b border-line/70 py-2 text-[14.5px]">
                <span className="text-ink-soft">Quantity</span>
                <span className="num">
                  {quantityMilli !== null && product ? formatQty(quantityMilli, product.unit) : "—"}
                </span>
              </div>
              <div className="flex justify-between border-b border-line/70 py-2 text-[14.5px]">
                <span className="text-ink-soft">Unit cost</span>
                <span className="num">
                  {costCentavos !== null ? formatMoney(costCentavos, currency) : "—"}
                </span>
              </div>
              <div className="flex justify-between border-b border-line/70 py-2 text-[14.5px]">
                <span className="text-ink-soft">Expiry</span>
                <span>{expiry || "No expiry"}</span>
              </div>
            </div>
            <div className="mt-4 flex items-baseline justify-between gap-3">
              <span className="text-[14px] text-ink-soft">Estimated total</span>
              <span className="font-display text-3xl leading-none tracking-[-0.02em]">
                {formatMoney(estimatedTotal, currency)}
              </span>
            </div>
            <p className="mt-3 max-w-[44ch] text-[13.5px] leading-relaxed text-ink-soft">
              The server computes the authoritative lot value and stock. Queued receives sync
              exactly once using the same idempotency key.
            </p>
          </aside>
        </div>
      ) : null}

      {products.length > 0 ? (
        <>
          <div className="h-20 lg:hidden" aria-hidden="true" />
          <div className="fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] z-20 border-t border-[color:var(--m3-outline-variant)] bg-[color:var(--m3-surface-2)] px-4 py-2.5 lg:hidden">
            <Button
              type="submit"
              form="receive-form"
              size="lg"
              className="w-full"
              disabled={busy}
              data-assistant-target="receive-stock"
            >
              {busy ? t("receive.busy") : t("receive.submit")}
            </Button>
          </div>
        </>
      ) : null}
    </PageEnter>
  );
}
