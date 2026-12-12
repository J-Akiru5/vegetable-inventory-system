// Read-only derivation used when the network is unavailable but a cached
// catalog exists. These numbers are explicitly approximate: waste totals and
// movement counts only exist on the server.

import type { CatalogSnapshot, DashboardData } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

export function dashboardFromCatalog(catalog: CatalogSnapshot, now = new Date()): DashboardData {
  const warningDays = Number.parseInt(catalog.settings.expiryWarningDays ?? "3", 10);
  const cutoff = now.getTime() + (Number.isFinite(warningDays) ? warningDays : 3) * DAY_MS;

  const inventoryValueCentavos = catalog.products.reduce(
    (sum, product) => sum + product.valueCentavos,
    0,
  );

  const lowStock = catalog.products
    .filter((product) => product.status === "low" || product.status === "out")
    .sort((a, b) => a.stockMilli - b.stockMilli);

  const expiring = catalog.lots
    .filter((lot) => {
      if (lot.stockMilli <= 0 || !lot.expiresAt) return false;
      const expires = new Date(lot.expiresAt).getTime();
      return Number.isFinite(expires) && expires <= cutoff;
    })
    .sort((a, b) => {
      const aTime = a.expiresAt ? new Date(a.expiresAt).getTime() : Number.POSITIVE_INFINITY;
      const bTime = b.expiresAt ? new Date(b.expiresAt).getTime() : Number.POSITIVE_INFINITY;
      return aTime - bTime;
    });

  const categoryValues = new Map<string, number>();
  for (const product of catalog.products) {
    categoryValues.set(
      product.category,
      (categoryValues.get(product.category) ?? 0) + product.valueCentavos,
    );
  }
  const categoryBreakdown = Array.from(categoryValues.entries())
    .map(([category, valueCentavos]) => ({ category, valueCentavos }))
    .sort((a, b) => b.valueCentavos - a.valueCentavos);

  return {
    kpis: {
      inventoryValueCentavos,
      lowStockCount: lowStock.length,
      expiringCount: expiring.length,
      waste7dCentavos: 0,
      movementCount7d: 0,
    },
    lowStock,
    expiring,
    recentMovements: [],
    categoryBreakdown,
    generatedAt: now.toISOString(),
  };
}
