// Client-side mirror of the frozen API contract (.ssot/contracts/api.md).
// Do not invent fields here; if the contract changes, the coordinator changes it first.

export type Unit = "kg" | "g" | "piece" | "crate" | "bunch";
export type MovementType = "receive" | "issue" | "waste" | "adjust" | "return";
export type StockStatus = "ok" | "low" | "out";
export type AdjustDirection = "in" | "out";

export interface Product {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  category: string;
  unit: Unit;
  reorderPointMilli: number;
  shelfLifeDays: number;
  defaultCostCentavos: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  stockMilli: number;
  valueCentavos: number;
  lotCount: number;
  nearestExpiry: string | null;
  status: StockStatus;
}

export interface Lot {
  id: string;
  productId: string;
  supplierId: string | null;
  supplierName: string | null;
  lotCode: string;
  receivedAt: string;
  expiresAt: string | null;
  unitCostCentavos: number;
  stockMilli: number;
  valueCentavos: number;
}

export interface Movement {
  id: string;
  lotId: string | null;
  productId: string;
  productName: string;
  type: MovementType;
  quantityMilli: number;
  unitCostCentavos: number | null;
  reason: string | null;
  note: string | null;
  reference: string | null;
  occurredAt: string;
  createdBy: string;
  createdAt: string;
  idempotencyKey: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  lotCount?: number;
}

export interface DashboardData {
  kpis: {
    inventoryValueCentavos: number;
    lowStockCount: number;
    expiringCount: number;
    waste7dCentavos: number;
    movementCount7d: number;
  };
  lowStock: Product[];
  expiring: Lot[];
  recentMovements: Movement[];
  categoryBreakdown: { category: string; valueCentavos: number }[];
  generatedAt: string;
}

export interface ProductsResponse {
  products: Product[];
}

export interface ProductDetailResponse {
  product: Product;
  lots: Lot[];
  movements: Movement[];
}

export interface SuppliersResponse {
  suppliers: Supplier[];
}

export interface MovementsResponse {
  movements: Movement[];
}

export interface ReportsData {
  days: number;
  wasteByReason: { reason: string; quantityMilli: number; valueCentavos: number }[];
  valueByCategory: { category: string; valueCentavos: number }[];
  movementTrend: {
    date: string;
    receivedMilli: number;
    issuedMilli: number;
    wastedMilli: number;
  }[];
  topWasteProducts: {
    productId: string;
    name: string;
    quantityMilli: number;
    valueCentavos: number;
  }[];
  totals: { receivedCentavos: number; wastedCentavos: number; issuedCentavos: number };
  generatedAt: string;
}

export interface SettingsResponse {
  settings: Record<string, string>;
}

export interface CatalogSnapshot {
  products: Product[];
  lots: Lot[];
  suppliers: Supplier[];
  settings: Record<string, string>;
  serverTime: string;
  version: string;
}

export interface MovementInput {
  type: MovementType;
  productId: string;
  lotId?: string;
  lot?: { lotCode: string; supplierId?: string; expiresAt?: string };
  quantityMilli: number;
  direction?: AdjustDirection;
  unitCostCentavos?: number;
  reason?: string;
  note?: string;
  reference?: string;
  occurredAt?: string;
  idempotencyKey: string;
}

export interface MovementResponse {
  movement: Movement;
  duplicate?: boolean;
}

export interface SyncResponse {
  results: Array<{
    idempotencyKey: string;
    status: "synced" | "duplicate" | "conflict" | "error";
    movement?: Movement;
    message?: string;
  }>;
  serverTime: string;
}

export interface HealthResponse {
  ok: boolean;
  version: string;
  db: string;
  time: string;
}

export type SettingsMap = Record<string, string>;

export interface SubmitMovementResult {
  status: "synced" | "duplicate" | "queued";
  movement?: Movement;
  idempotencyKey: string;
}
