// Typed fetch layer over the frozen API contract. Same-origin only.

import type {
  CatalogSnapshot,
  DashboardData,
  HealthResponse,
  MovementInput,
  MovementResponse,
  MovementsResponse,
  Product,
  ProductDetailResponse,
  ProductsResponse,
  ReportsData,
  SettingsResponse,
  Supplier,
  SuppliersResponse,
  SyncResponse,
} from "./types";

export interface ProductDraft {
  sku: string;
  barcode?: string;
  name: string;
  category: string;
  unit: Product["unit"];
  reorderPointMilli?: number;
  shelfLifeDays?: number;
  defaultCostCentavos?: number;
  isActive?: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string; details?: unknown };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "network_error", "No connection to the local server.");
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const envelope = (body ?? {}) as ErrorEnvelope;
    const code = envelope.error?.code ?? `http_${response.status}`;
    const message =
      envelope.error?.message ??
      (response.status === 401
        ? "Your session expired. Log in again."
        : `The server answered ${response.status}.`);
    throw new ApiError(response.status, code, message, envelope.error?.details);
  }

  return body as T;
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const api = {
  session: () => request<{ authenticated: boolean }>("/api/auth/session"),
  login: (pin: string) =>
    request<{ ok: true; user: { name: string } }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ pin }),
    }),
  logout: () => request<{ ok: true }>("/api/auth/logout", { method: "POST" }),

  dashboard: () => request<DashboardData>("/api/dashboard"),

  products: (params: { q?: string; category?: string; status?: string } = {}) =>
    request<ProductsResponse>(`/api/products${query(params)}`),

  product: (id: string) =>
    request<ProductDetailResponse>(`/api/products/${encodeURIComponent(id)}`),

  createProduct: (input: ProductDraft) =>
    request<{ product: Product }>("/api/products", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  updateProduct: (id: string, patch: Partial<ProductDraft>) =>
    request<{ product: Product }>(`/api/products/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  suppliers: () => request<SuppliersResponse>("/api/suppliers"),

  createSupplier: (input: { name: string; contactName?: string; phone?: string; notes?: string }) =>
    request<{ supplier: Supplier }>("/api/suppliers", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  movements: (
    params: { type?: string; productId?: string; from?: string; to?: string; limit?: number } = {},
  ) => request<MovementsResponse>(`/api/movements${query(params)}`),

  createMovement: (input: MovementInput) =>
    request<MovementResponse>("/api/movements", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  sync: (movements: MovementInput[]) =>
    request<SyncResponse>("/api/sync", {
      method: "POST",
      body: JSON.stringify({ movements }),
    }),

  catalog: () => request<CatalogSnapshot>("/api/catalog"),

  reports: (days: number) => request<ReportsData>(`/api/reports${query({ days })}`),

  settings: () => request<SettingsResponse>("/api/settings"),

  saveSettings: (settings: Record<string, string>) =>
    request<SettingsResponse>("/api/settings", {
      method: "PUT",
      body: JSON.stringify({ settings }),
    }),

  health: () => request<HealthResponse>("/api/health"),
};

/** Human-friendly message for any thrown value. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return "The local server did not answer. Check that it is running.";
    if (error.status === 401) return "Your session expired. Log in again.";
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Try again.";
}

export function availableFromDetails(details: unknown): number | null {
  if (!details || typeof details !== "object") return null;
  const value = (details as { availableMilli?: unknown }).availableMilli;
  return typeof value === "number" ? value : null;
}
