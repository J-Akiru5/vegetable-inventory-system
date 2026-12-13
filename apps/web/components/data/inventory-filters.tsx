"use client";

import { Button, cn } from "@vis/ui";
import { Check, Download } from "lucide-react";
import { useI18n } from "@/components/providers/language-provider";
import { Sheet } from "@/components/ui/sheet";

export type InventorySort = "default" | "name" | "stock" | "expiry" | "value";
export type InventoryStatus = "all" | "low" | "out" | "ok";

export const INVENTORY_SORT_OPTIONS: InventorySort[] = [
  "default",
  "name",
  "stock",
  "expiry",
  "value",
];

export function parseSort(value: string): InventorySort {
  return value === "name" || value === "stock" || value === "expiry" || value === "value"
    ? value
    : "default";
}

function ChoiceRow({
  name,
  label,
  checked,
  onSelect,
}: {
  name: string;
  label: string;
  checked: boolean;
  onSelect: () => void;
}) {
  return (
    <label
      className={cn(
        "m3-state flex h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px]",
        "focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-leaf",
        checked
          ? "bg-[color:var(--m3-primary-container)] font-semibold text-[color:var(--m3-on-primary-container)]"
          : "font-medium text-ink",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {checked ? <Check size={18} strokeWidth={2.4} aria-hidden="true" /> : null}
    </label>
  );
}

/**
 * Compact-width filter and sort sheet. Desktop keeps the inline controls; this
 * is the thumb-reachable equivalent, and it never changes what the API
 * returns — `sort` only reorders the products already on this page.
 */
export function InventoryFilterSheet({
  open,
  onClose,
  categories,
  category,
  status,
  sort,
  onCategory,
  onStatus,
  onSort,
  onClear,
  onExport,
  exporting,
  resultCount,
  pageCount,
}: {
  open: boolean;
  onClose: () => void;
  categories: string[];
  category: string;
  status: InventoryStatus;
  sort: InventorySort;
  onCategory: (value: string) => void;
  onStatus: (value: InventoryStatus) => void;
  onSort: (value: InventorySort) => void;
  onClear: () => void;
  onExport: () => void;
  exporting: boolean;
  resultCount: number;
  pageCount: number;
}) {
  const { t, category: categoryName } = useI18n();
  const sortLabel: Record<InventorySort, string> = {
    default: t("mobile.sortDefault"),
    name: t("mobile.sortName"),
    stock: t("mobile.sortStock"),
    expiry: t("mobile.sortExpiry"),
    value: t("mobile.sortValue"),
  };
  const statusOptions = [
    { value: "all" as const, label: t("common.all") },
    { value: "low" as const, label: t("common.low") },
    { value: "out" as const, label: t("common.out") },
  ];

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("mobile.filterTitle")}
      description={t("mobile.filterBody")}
      footer={
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={onClear} className="h-12 shrink-0">
            {t("mobile.clearAll")}
          </Button>
          <Button onClick={onClose} className="h-12 flex-1">
            {t("mobile.showResults", { count: resultCount })}
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        <fieldset>
          <legend className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
            {t("inventory.category")}
          </legend>
          <div className="mt-1.5 space-y-0.5">
            <ChoiceRow
              name="inventory-category"
              label={t("common.all")}
              checked={category === "all"}
              onSelect={() => onCategory("all")}
            />
            {categories.map((entry) => (
              <ChoiceRow
                key={entry}
                name="inventory-category"
                label={categoryName(entry)}
                checked={category === entry}
                onSelect={() => onCategory(entry)}
              />
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
            {t("inventory.status")}
          </legend>
          <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-full border border-line p-1">
            {statusOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={status === option.value}
                onClick={() => onStatus(option.value)}
                className={cn(
                  "m3-state h-12 rounded-full text-[14.5px] transition-colors",
                  status === option.value
                    ? "bg-[color:var(--m3-primary-container)] font-semibold text-[color:var(--m3-on-primary-container)]"
                    : "font-medium text-ink-soft",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
            {t("mobile.sortBy")}
          </legend>
          <div className="mt-1.5 space-y-0.5">
            {INVENTORY_SORT_OPTIONS.map((option) => (
              <ChoiceRow
                key={option}
                name="inventory-sort"
                label={sortLabel[option]}
                checked={sort === option}
                onSelect={() => onSort(option)}
              />
            ))}
          </div>
          {pageCount < resultCount ? (
            <p className="mt-2 px-3 text-[13px] leading-relaxed text-ink-soft">
              {t("mobile.sortNote", { count: pageCount })}
            </p>
          ) : null}
        </fieldset>

        <Button
          variant="secondary"
          onClick={onExport}
          disabled={exporting}
          className="h-12 w-full justify-start"
        >
          <Download size={16} strokeWidth={1.8} aria-hidden="true" />
          {exporting ? t("common.loading") : t("common.exportCsv")}
        </Button>
      </div>
    </Sheet>
  );
}
