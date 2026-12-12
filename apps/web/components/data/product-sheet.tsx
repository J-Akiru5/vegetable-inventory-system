"use client";

import { Button, Input, Label, Select } from "@vis/ui";
import { CircleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/providers/language-provider";
import { Sheet } from "@/components/ui/sheet";
import { ApiError, api, type ProductDraft } from "@/lib/client/api";
import {
  centavosToInput,
  milliToInput,
  parseDecimalToMilli,
  parseMoneyToCentavos,
} from "@/lib/client/format";
import type { Product, Unit } from "@/lib/client/types";

const UNIT_VALUES: Unit[] = ["kg", "g", "piece", "crate", "bunch"];

export function ProductSheet({
  open,
  onClose,
  product,
  categories,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  product?: Product | null;
  categories: string[];
  onSaved: (product: Product) => void;
}) {
  const { t } = useI18n();
  const editing = Boolean(product);
  const fallbackCategory = categories[0] ?? "";
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [category, setCategory] = useState("");
  const [unit, setUnit] = useState<Unit>("kg");
  const [reorder, setReorder] = useState("2");
  const [shelfLife, setShelfLife] = useState("7");
  const [cost, setCost] = useState("0.00");
  const [active, setActive] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(product?.name ?? "");
    setSku(product?.sku ?? "");
    setBarcode(product?.barcode ?? "");
    setCategory(product?.category ?? fallbackCategory);
    setUnit(product?.unit ?? "kg");
    setReorder(product ? milliToInput(product.reorderPointMilli) : "2");
    setShelfLife(product ? String(product.shelfLifeDays) : "7");
    setCost(product ? centavosToInput(product.defaultCostCentavos) : "0.00");
    setActive(product?.isActive ?? true);
    setError("");
    setBusy(false);
  }, [open, product, fallbackCategory]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!name.trim() || !sku.trim() || !category.trim()) {
      setError("Name, SKU and category are required.");
      return;
    }
    const reorderPointMilli = parseDecimalToMilli(reorder);
    const defaultCostCentavos = parseMoneyToCentavos(cost);
    const shelfDays = Number(shelfLife);
    if (reorderPointMilli === null) {
      setError("Reorder point must be a number, for example 2 or 2.5.");
      return;
    }
    if (defaultCostCentavos === null) {
      setError("Default cost must be a valid amount.");
      return;
    }
    if (!Number.isInteger(shelfDays) || shelfDays < 0 || shelfDays > 3650) {
      setError("Shelf life must be a whole number of days.");
      return;
    }

    const draft: ProductDraft = {
      sku: sku.trim(),
      barcode: barcode.trim() || undefined,
      name: name.trim(),
      category: category.trim(),
      unit,
      reorderPointMilli,
      shelfLifeDays: shelfDays,
      defaultCostCentavos,
      ...(editing ? { isActive: active } : {}),
    };

    setBusy(true);
    try {
      const result = product
        ? await api.updateProduct(product.id, draft)
        : await api.createProduct(draft);
      onSaved(result.product);
      onClose();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "The product could not be saved. Check the fields and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? t("inventory.editTitle") : t("inventory.addTitle")}
      description={editing ? t("inventory.editBody") : t("inventory.addBody")}
      size="lg"
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="product-form" className="flex-[1.4]" disabled={busy}>
            {busy ? "Saving…" : editing ? "Save product" : "Add product"}
          </Button>
        </div>
      }
    >
      <form id="product-form" onSubmit={submit} className="space-y-4">
        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2 border border-beet/25 bg-beet/10 px-3 py-2 text-[12.5px] text-beet"
          >
            <CircleAlert size={14} className="mt-0.5 shrink-0" />
            {error}
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="product-name" hint={t("common.required")}>
              {t("common.name")}
            </Label>
            <Input
              id="product-name"
              data-autofocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Kangkong"
              autoComplete="off"
            />
          </div>
          <div>
            <Label htmlFor="product-sku" hint={t("common.required")}>
              SKU
            </Label>
            <Input
              id="product-sku"
              value={sku}
              onChange={(event) => setSku(event.target.value.toUpperCase())}
              placeholder="VEG-013"
              autoComplete="off"
              className="num"
            />
          </div>
          <div>
            <Label htmlFor="product-barcode" hint={t("inventory.barcodeHint")}>
              {t("inventory.barcode")}
            </Label>
            <Input
              id="product-barcode"
              value={barcode}
              onChange={(event) => setBarcode(event.target.value)}
              placeholder={t("inventory.scanOrType")}
              autoComplete="off"
              className="num"
            />
          </div>
          <div>
            <Label htmlFor="product-category" hint={t("common.required")}>
              {t("common.category")}
            </Label>
            <Input
              id="product-category"
              list="product-categories"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              placeholder="Leafy greens"
              autoComplete="off"
            />
            <datalist id="product-categories">
              {categories.map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
          </div>
          <div>
            <Label htmlFor="product-unit" hint={t("inventory.baseUnit")}>
              {t("common.unit")}
            </Label>
            <Select
              id="product-unit"
              value={unit}
              onChange={(event) => setUnit(event.target.value as Unit)}
            >
              {UNIT_VALUES.map((value) => (
                <option key={value} value={value}>
                  {t(`unit.${value}` as "unit.kg")}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="product-reorder" hint={t("inventory.reorderHint")}>
              {t("inventory.reorderPoint")}
            </Label>
            <Input
              id="product-reorder"
              inputMode="decimal"
              value={reorder}
              onChange={(event) => setReorder(event.target.value)}
              className="num"
            />
          </div>
          <div>
            <Label htmlFor="product-shelf" hint={t("common.days")}>
              {t("inventory.shelfLife")}
            </Label>
            <Input
              id="product-shelf"
              inputMode="numeric"
              value={shelfLife}
              onChange={(event) => setShelfLife(event.target.value.replace(/\D/g, ""))}
              className="num"
            />
          </div>
          <div>
            <Label htmlFor="product-cost" hint={t("inventory.perUnit")}>
              {t("inventory.defaultCost")}
            </Label>
            <Input
              id="product-cost"
              inputMode="decimal"
              value={cost}
              onChange={(event) => setCost(event.target.value)}
              className="num"
            />
          </div>
          {editing ? (
            <label className="flex items-center gap-2.5 self-end pb-2 text-[12.5px] text-ink-soft">
              <input
                type="checkbox"
                checked={active}
                onChange={(event) => setActive(event.target.checked)}
                className="h-4 w-4 rounded border-line accent-leaf"
              />
              {t("inventory.activeCatalog")}
            </label>
          ) : null}
        </div>

        <p className="border-t border-line pt-3 text-[11.5px] leading-relaxed text-muted">
          Barcodes must be unique. A keyboard-wedge scanner types into the barcode field. Cost is a
          reference for receiving, not a valuation; historical COGS comes from the lot cost.
        </p>
      </form>
    </Sheet>
  );
}
