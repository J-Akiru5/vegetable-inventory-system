// Typed fetch layer over the frozen API contract. Same-origin only.

import { type Locale, translate } from "../i18n";
import { clearStoredSessionSnapshot, saveSessionSnapshot } from "./session-cache";
import type {
  AiProviderConfig,
  AiProvidersResponse,
  AssistantReply,
  AuditResponse,
  CatalogSnapshot,
  DashboardData,
  HealthResponse,
  LoginResponse,
  Member,
  MemberPermissionState,
  MemberRole,
  MembersResponse,
  MovementInput,
  MovementResponse,
  MovementsResponse,
  OrganizationSummary,
  Permission,
  PlatformOverview,
  PlatformUser,
  PlatformUsersResponse,
  Product,
  ProductDetailResponse,
  ProductsResponse,
  ReportsData,
  SessionData,
  SessionResponse,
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

export interface AiProviderDraft {
  id?: string;
  orgId?: string | null;
  provider: AiProviderConfig["provider"];
  label?: string;
  baseUrl?: string | null;
  model?: string | null;
  apiKeyEnv?: string | null;
  apiKey?: string;
  clearKey?: boolean;
  enabled?: boolean;
  priority?: number;
}

export const api = {
  session: () => request<SessionResponse>("/api/auth/session"),
  login: (input: { email: string; password: string; orgSlug?: string }) =>
    request<LoginResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  logout: async () => {
    try {
      return await request<{ ok: true }>("/api/auth/logout", { method: "POST" });
    } finally {
      // The user asked this device to sign out, so a later offline reload must
      // not resurrect the snapshot even when the network call itself failed.
      clearStoredSessionSnapshot();
    }
  },
  switchOrg: (orgId: string) =>
    request<{ ok: true; session: SessionData }>("/api/auth/org", {
      method: "POST",
      body: JSON.stringify({ orgId }),
    }),
  changePassword: async (input: { currentPassword: string; newPassword: string }) => {
    const response = await request<{ ok: true; session: SessionData }>("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(input),
    });
    // A profile update can change the display identity and permissions. The
    // settings page does not adopt the returned session, so refresh the
    // offline snapshot here; a wrong current password throws and leaves the
    // valid snapshot untouched.
    saveSessionSnapshot(response.session);
    return response;
  },

  assistant: (messages: Array<{ role: "user" | "assistant"; content: string }>, locale: string) =>
    request<AssistantReply>("/api/ai/chat", {
      method: "POST",
      body: JSON.stringify({ messages, locale }),
    }),

  members: () => request<MembersResponse>("/api/org/members"),
  createMember: (input: {
    username: string;
    name: string;
    email: string;
    password: string;
    role: MemberRole;
  }) =>
    request<{ member: Member }>("/api/org/members", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateMemberRole: (userId: string, role: MemberRole) =>
    request<{ member: Member }>("/api/org/members", {
      method: "PATCH",
      body: JSON.stringify({ userId, role }),
    }),
  removeMember: (userId: string) =>
    request<{ ok: true }>(`/api/org/members${query({ userId })}`, { method: "DELETE" }),
  audit: (params: { page?: number; pageSize?: number; limit?: number } = {}) =>
    request<AuditResponse>(`/api/org/audit${query(params)}`),
  memberPermissions: (userId: string) =>
    request<{ permissions: MemberPermissionState }>(
      `/api/org/members/permissions${query({ userId })}`,
    ),
  setMemberPermission: (
    userId: string,
    permission: Permission,
    state: "default" | "grant" | "revoke",
  ) =>
    request<{ permissions: MemberPermissionState }>("/api/org/members/permissions", {
      method: "PATCH",
      body: JSON.stringify({ userId, permission, state }),
    }),
  resetMemberPassword: (userId: string, password: string) =>
    request<{ ok: true }>("/api/org/members/password", {
      method: "POST",
      body: JSON.stringify({ userId, password }),
    }),

  aiProviders: () => request<AiProvidersResponse>("/api/org/ai"),
  saveAiProvider: (input: AiProviderDraft) =>
    request<{ provider: AiProviderConfig }>("/api/org/ai", {
      method: input.id ? "PATCH" : "POST",
      body: JSON.stringify(input),
    }),
  deleteAiProvider: (id: string) =>
    request<{ ok: true }>(`/api/org/ai${query({ id })}`, { method: "DELETE" }),
  testAiProvider: (id: string) =>
    request<{ ok: boolean; reply: string; provider: string; model: string }>(
      `/api/org/ai/test${query({ id })}`,
      { method: "POST", body: JSON.stringify({}) },
    ),

  platformOverview: () => request<PlatformOverview>("/api/platform/overview"),
  platformAudit: (params: { page?: number; pageSize?: number } = {}) =>
    request<AuditResponse>(`/api/platform/audit${query(params)}`),
  platformOrgs: () => request<{ organizations: OrganizationSummary[] }>("/api/platform/orgs"),
  createPlatformOrg: (input: { name: string; slug?: string; plan?: string }) =>
    request<{ organization: OrganizationSummary }>("/api/platform/orgs", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updatePlatformOrg: (input: {
    id: string;
    name?: string;
    slug?: string;
    status?: string;
    plan?: string;
  }) =>
    request<{ organization: OrganizationSummary }>("/api/platform/orgs", {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  platformUsers: (params: { page?: number; pageSize?: number } = {}) =>
    request<PlatformUsersResponse>(`/api/platform/users${query(params)}`),
  platformUserDirectory: () => request<{ users: PlatformUser[] }>("/api/platform/users?all=1"),
  createPlatformUser: (input: {
    username: string;
    name: string;
    email: string;
    password: string;
    orgId?: string;
    role?: MemberRole;
    platformAdmin?: boolean;
  }) =>
    request<{ user: PlatformUser }>("/api/platform/users", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updatePlatformUser: (input: {
    id: string;
    name?: string;
    email?: string | null;
    password?: string;
    isActive?: boolean;
    platformAdmin?: boolean;
  }) =>
    request<{ user: PlatformUser }>("/api/platform/users", {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  attachPlatformMembership: (userId: string, orgId: string, role: MemberRole) =>
    request<{ member: Member }>("/api/platform/memberships", {
      method: "POST",
      body: JSON.stringify({ userId, orgId, role }),
    }),
  detachPlatformMembership: (userId: string, orgId: string) =>
    request<{ ok: true }>(`/api/platform/memberships${query({ userId, orgId })}`, {
      method: "DELETE",
    }),
  platformAiProviders: (orgId?: string) =>
    request<AiProvidersResponse>(`/api/platform/ai${query({ orgId })}`),
  savePlatformAiProvider: (input: AiProviderDraft) =>
    request<{ provider: AiProviderConfig }>("/api/platform/ai", {
      method: input.id ? "PATCH" : "POST",
      body: JSON.stringify(input),
    }),
  deletePlatformAiProvider: (id: string, orgId?: string) =>
    request<{ ok: true }>(`/api/platform/ai${query({ id, orgId })}`, { method: "DELETE" }),
  testPlatformAiProvider: (id: string, orgId?: string) =>
    request<{ ok: boolean; reply: string; provider: string; model: string }>(
      `/api/platform/ai/test${query({ id, orgId })}`,
      { method: "POST", body: JSON.stringify({}) },
    ),

  dashboard: () => request<DashboardData>("/api/dashboard"),

  products: (
    params: {
      q?: string;
      category?: string;
      status?: string;
      page?: number;
      pageSize?: number;
      all?: boolean;
    } = {},
  ) =>
    request<ProductsResponse>(
      `/api/products${query({
        q: params.q,
        category: params.category,
        status: params.status,
        page: params.page,
        pageSize: params.pageSize,
        all: params.all ? 1 : undefined,
      })}`,
    ),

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
    params: {
      type?: string;
      productId?: string;
      from?: string;
      to?: string;
      page?: number;
      pageSize?: number;
      limit?: number;
    } = {},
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
function currentLocale(): Locale {
  if (typeof document === "undefined") return "en";
  const match = document.cookie.match(/(?:^|;\s*)vis_locale=(en|tl|hil)/);
  return (match?.[1] as Locale | undefined) ?? "en";
}

export function describeError(error: unknown): string {
  const locale = currentLocale();
  if (error instanceof ApiError) {
    if (error.status === 0) return translate(locale, "error.network");
    if (error.status === 401) return translate(locale, "error.session");
    if (error.code === "forbidden") return translate(locale, "error.forbidden");
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return translate(locale, "error.generic");
}

export function availableFromDetails(details: unknown): number | null {
  if (!details || typeof details !== "object") return null;
  const value = (details as { availableMilli?: unknown }).availableMilli;
  return typeof value === "number" ? value : null;
}
