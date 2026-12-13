import { cn, StockBar } from "@vis/ui";
import Link from "next/link";
import { useI18n } from "@/components/providers/language-provider";
import { StatusBadge } from "@/components/ui/badges";
import { expiryLabel, formatMoney, formatQty } from "@/lib/client/format";
import type { Product } from "@/lib/client/types";

function stockMax(product: Product): number {
  return Math.max(product.reorderPointMilli * 2, product.stockMilli, 1);
}

function ExpiryCell({ product }: { product: Product }) {
  if (!product.nearestExpiry) {
    return <span className="text-[14px] text-ink-soft">No expiry</span>;
  }
  const days = Math.ceil(
    (new Date(product.nearestExpiry).getTime() - Date.now()) / (24 * 60 * 60 * 1000),
  );
  const urgent = days <= 3;
  return (
    <span className={cn("text-[14px]", urgent ? "font-medium text-beet" : "text-ink-soft")}>
      {expiryLabel(product.nearestExpiry)}
    </span>
  );
}

export function ProductRow({ product, currency = "PHP" }: { product: Product; currency?: string }) {
  const { t, category } = useI18n();
  return (
    <Link
      href={`/inventory/${product.id}`}
      className="block border-b border-line/70 transition-colors last:border-0 hover:bg-raised/70"
    >
      <div className="flex flex-col gap-2 py-3 lg:hidden">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="truncate text-[16px] font-semibold">{product.name}</span>
              <span className="font-mono text-[12px] uppercase tracking-[0.08em] text-ink-soft">
                {product.sku}
              </span>
            </div>
            <div className="mt-0.5 text-[14px] text-ink-soft">
              {category(product.category)} ·{" "}
              {product.lotCount === 1
                ? t("inventory.lotSingle")
                : t("inventory.lotPlural", { count: product.lotCount })}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="num text-[15.5px] font-medium">
              {formatMoney(product.valueCentavos, currency)}
            </div>
            <div className="text-[12px] uppercase tracking-[0.1em] text-ink-soft">
              {t("inventory.value")}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <StockBar
            value={product.stockMilli}
            max={stockMax(product)}
            status={product.status}
            className="flex-1"
          />
          <span className="num text-[14.5px] font-medium">
            {formatQty(product.stockMilli, product.unit)}
          </span>
          <StatusBadge status={product.status} />
        </div>
        <div className="flex items-center justify-between text-[13.5px]">
          <span className="text-ink-soft">
            {t("inventory.reorderPoint")} {formatQty(product.reorderPointMilli, product.unit)}
          </span>
          <ExpiryCell product={product} />
        </div>
      </div>

      <div className="hidden items-center gap-4 py-3 lg:grid lg:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)_170px_120px_110px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="truncate text-[16px] font-semibold">{product.name}</span>
            <span className="font-mono text-[12px] uppercase tracking-[0.08em] text-ink-soft">
              {product.sku}
            </span>
          </div>
          <div className="mt-0.5 text-[14px] text-ink-soft">
            {product.lotCount === 1
              ? t("inventory.lotSingle")
              : t("inventory.lotPlural", { count: product.lotCount })}
          </div>
        </div>
        <div className="text-[14.5px] text-ink-soft">{category(product.category)}</div>
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="num text-[15px] font-medium">
              {formatQty(product.stockMilli, product.unit)}
            </span>
            <StatusBadge status={product.status} />
          </div>
          <StockBar
            value={product.stockMilli}
            max={stockMax(product)}
            status={product.status}
            className="mt-1.5"
          />
        </div>
        <div>
          <ExpiryCell product={product} />
        </div>
        <div className="num text-right text-[15px] font-medium">
          {formatMoney(product.valueCentavos, currency)}
        </div>
      </div>
    </Link>
  );
}
