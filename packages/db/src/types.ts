export type Unit = "kg" | "g" | "piece" | "crate" | "bunch";
export type MovementType = "receive" | "issue" | "waste" | "adjust" | "return";
export type StockStatus = "ok" | "low" | "out";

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

export interface ProductInput {
  sku: string;
  barcode?: string;
  name: string;
  category: string;
  unit: Unit;
  reorderPointMilli?: number;
  shelfLifeDays?: number;
  defaultCostCentavos?: number;
}

export type ProductPatch = Partial<ProductInput> & { isActive?: boolean };

export interface SupplierInput {
  name: string;
  contactName?: string;
  phone?: string;
  notes?: string;
}

export interface LotRef {
  lotCode: string;
  supplierId?: string;
  expiresAt?: string;
}

export interface MovementInput {
  type: MovementType;
  productId: string;
  lotId?: string;
  lot?: LotRef;
  quantityMilli: number;
  direction?: "in" | "out";
  unitCostCentavos?: number;
  reason?: string;
  note?: string;
  reference?: string;
  occurredAt?: string;
  createdBy?: string;
  idempotencyKey: string;
}

export interface MovementFilter {
  type?: MovementType;
  productId?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export interface ProductFilter {
  q?: string;
  category?: string;
  status?: StockStatus | "all";
}

export interface Dashboard {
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

export interface Report {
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

export interface Catalog {
  products: Product[];
  lots: Lot[];
  suppliers: Supplier[];
  settings: Record<string, string>;
  serverTime: string;
  version: string;
}

export type SyncStatus = "synced" | "duplicate" | "conflict" | "error";

export interface SyncResult {
  idempotencyKey: string;
  status: SyncStatus;
  movement?: Movement;
  message?: string;
}

export class AppError extends Error {
  code: string;
  status: number;
  details?: unknown;

  constructor(code: string, message: string, status = 400, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}
