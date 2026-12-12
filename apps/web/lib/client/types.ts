// Client-side mirror of the frozen API contract (.ssot/contracts/api.md).
// Do not invent fields here; if the contract changes, the coordinator changes it first.

import type { AssistantAction } from "../ai/actions";

export type Unit = "kg" | "g" | "piece" | "crate" | "bunch";
export type MovementType = "receive" | "issue" | "waste" | "adjust" | "return";
export type StockStatus = "ok" | "low" | "out";
export type AdjustDirection = "in" | "out";
export type MemberRole = "owner" | "admin" | "manager" | "staff" | "viewer";
export type Permission =
  | "view_dashboard"
  | "view_inventory"
  | "view_movements"
  | "view_reports"
  | "record_movements"
  | "manage_catalog"
  | "manage_suppliers"
  | "manage_settings"
  | "manage_members"
  | "manage_ai"
  | "use_ai";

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

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  from: number;
  to: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

export interface ProductsResponse {
  products: Product[];
  pagination?: Pagination;
  categories?: string[];
  filteredValueCentavos?: number;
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
  pagination: Pagination;
}

export interface AuditResponse {
  entries: AuditEntry[];
  pagination: Pagination;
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

export interface SessionUser {
  id: string;
  name: string;
  username: string;
  email: string | null;
}

export interface SessionOrg {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended" | "archived";
  plan: "stall" | "market" | "network";
  role: MemberRole | null;
}

export interface SessionMembership {
  orgId: string;
  orgName: string;
  orgSlug: string;
  orgStatus: "active" | "suspended" | "archived";
  role: MemberRole;
}

export interface SessionData {
  authenticated: true;
  user: SessionUser;
  org: SessionOrg | null;
  memberships: SessionMembership[];
  permissions: Permission[];
  platformAdmin: boolean;
}

export interface SignedOutSession {
  authenticated: false;
}

export type SessionResponse = SessionData | SignedOutSession;

export interface LoginResponse {
  ok: true;
  session: SessionData;
  redirectTo: string;
}

export interface Member {
  membershipId: string;
  userId: string;
  username: string;
  name: string;
  email: string | null;
  role: MemberRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface MembersResponse {
  members: Member[];
}

export interface MemberPermissionState {
  membershipId: string;
  userId: string;
  role: MemberRole;
  defaults: Permission[];
  overrides: Array<{ permission: Permission; state: "grant" | "revoke" }>;
  effective: Permission[];
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended" | "archived";
  plan: "stall" | "market" | "network";
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  productCount: number;
  movementCount: number;
  lastActivityAt: string | null;
}

export interface PlatformOverview {
  counts: {
    organizations: number;
    activeOrganizations: number;
    users: number;
    memberships: number;
    products: number;
    movements: number;
    aiProviders: number;
  };
  organizations: OrganizationSummary[];
  recentAudit: AuditEntry[];
  generatedAt: string;
}

export interface AuditEntry {
  id: string;
  orgId: string | null;
  orgName: string | null;
  actorId: string | null;
  actor: string;
  action: string;
  entity: string;
  entityId: string | null;
  detail: unknown;
  createdAt: string;
}

export interface PlatformUser extends SessionUser {
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  memberships: SessionMembership[];
  platformAdmin: boolean;
}

export interface PlatformUsersResponse {
  users: PlatformUser[];
  pagination?: Pagination;
}

export interface AiProviderConfig {
  id: string;
  orgId: string | null;
  provider: "openai" | "openai-compatible" | "gemini" | "anthropic" | "opencode-go";
  label: string;
  baseUrl: string | null;
  model: string | null;
  apiKeyEnv: string | null;
  hasKey: boolean;
  keyLast4: string | null;
  enabled: boolean;
  priority: number;
  params: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AiProviderCatalogEntry {
  id: AiProviderConfig["provider"];
  label: string;
  description: string;
  model: string;
  baseUrl: string;
  needsBaseUrl?: boolean;
}

export interface AiProvidersResponse {
  organization: AiProviderConfig[];
  platform: AiProviderConfig[];
  secretStorage: "dedicated" | "app-secret";
  catalog: AiProviderCatalogEntry[];
  organizationInfo?: { id: string; name: string; slug: string };
  scope?: { type: "platform" | "organization"; orgId?: string; name?: string };
}

export interface AssistantReply {
  content: string;
  actions: AssistantAction[];
  provider: string;
  model: string | null;
  local: boolean;
  fallbackReason: "no_provider" | "provider_error" | null;
  notice: string | null;
}
