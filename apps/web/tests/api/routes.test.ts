import {
  addMember,
  closeDatabase,
  createOrganization,
  createProduct,
  createProfile,
  DEFAULT_ORG_ID,
  setPlatformAdmin,
} from "@vis/db";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  closeTestDb,
  insertAuthUser,
  resetDb,
} from "../../../../packages/db/tests/helpers/test-db";

const authState = vi.hoisted(() => ({
  userId: null as string | null,
  email: null as string | null,
  orgId: null as string | null,
}));

vi.mock("../../lib/supabase/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/supabase/session")>();
  return {
    ...actual,
    getAuthenticatedUser: async () =>
      authState.userId ? { userId: authState.userId, email: authState.email } : null,
    readActiveOrgCookie: async () => authState.orgId,
  };
});

const { POST: loginPost } = await import("../../app/api/auth/login/route");
const { GET: sessionGet } = await import("../../app/api/auth/session/route");
const { GET: catalogGet } = await import("../../app/api/catalog/route");
const { GET: dashboardGet } = await import("../../app/api/dashboard/route");
const { GET: healthGet } = await import("../../app/api/health/route");
const { GET: movementsGet, POST: movementsPost } = await import("../../app/api/movements/route");
const {
  DELETE: orgAiDelete,
  GET: orgAiGet,
  POST: orgAiPost,
} = await import("../../app/api/org/ai/route");
const { GET: orgAuditGet } = await import("../../app/api/org/audit/route");
const { PATCH: memberPermissionsPatch } = await import(
  "../../app/api/org/members/permissions/route"
);
const { GET: membersGet, PATCH: membersPatch } = await import("../../app/api/org/members/route");
const { GET: platformAuditGet } = await import("../../app/api/platform/audit/route");
const { DELETE: platformMembershipDelete, POST: platformMembershipPost } = await import(
  "../../app/api/platform/memberships/route"
);
const { GET: platformOverviewGet } = await import("../../app/api/platform/overview/route");
const {
  GET: platformOrgsGet,
  PATCH: platformOrgsPatch,
  POST: platformOrgsPost,
} = await import("../../app/api/platform/orgs/route");
const { GET: platformUsersGet } = await import("../../app/api/platform/users/route");
const { GET: productGet, PATCH: productPatch } = await import("../../app/api/products/[id]/route");
const { GET: productsGet, POST: productsPost } = await import("../../app/api/products/route");
const { GET: reportsGet } = await import("../../app/api/reports/route");
const { GET: settingsGet, PUT: settingsPut } = await import("../../app/api/settings/route");
const { GET: suppliersGet, POST: suppliersPost } = await import("../../app/api/suppliers/route");
const { POST: syncPost } = await import("../../app/api/sync/route");

const ORG = DEFAULT_ORG_ID;

let ownerId = "";
let viewerId = "";
let staffId = "";
let platformId = "";
let tagumId = "";
let productId = "";
let tagumProductId = "";

function request(method: string, path: string, body?: unknown): Request {
  const headers = new Headers();
  if (body !== undefined) headers.set("content-type", "application/json");
  return new Request(`http://localhost${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function get(path: string): Request {
  return request("GET", path);
}

function post(path: string, body: unknown): Request {
  return request("POST", path, body);
}

function patch(path: string, body: unknown): Request {
  return request("PATCH", path, body);
}

function put(path: string, body: unknown): Request {
  return request("PUT", path, body);
}

function del(path: string): Request {
  return request("DELETE", path);
}

function asUser(userId: string | null, orgId: string | null = null): void {
  authState.userId = userId;
  authState.email = userId ? `${userId}@example.test` : null;
  authState.orgId = orgId;
}

async function makeProfile(username: string, name: string) {
  const auth = await insertAuthUser(`${username}@example.test`);
  return createProfile({ id: auth.id, username, name, email: auth.email });
}

beforeAll(async () => {
  await resetDb();

  const owner = await makeProfile("route-owner", "Route Owner");
  ownerId = owner.id;
  const viewer = await makeProfile("route-viewer", "Route Viewer");
  viewerId = viewer.id;
  const staff = await makeProfile("route-staff", "Route Staff");
  staffId = staff.id;
  const platform = await makeProfile("route-platform", "Route Platform");
  platformId = platform.id;

  await addMember(ORG, ownerId, "owner");
  await addMember(ORG, viewerId, "viewer");
  await addMember(ORG, staffId, "staff");
  await setPlatformAdmin(platformId, true);

  const tagum = await createOrganization({ name: "Route Tagum", slug: "route-tagum" });
  tagumId = tagum.id;
  await addMember(tagumId, ownerId, "owner");

  const product = await createProduct(ORG, {
    sku: "ROUTE-001",
    name: "Route Kangkong",
    category: "Leafy greens",
    unit: "bunch",
    reorderPointMilli: 2000,
    shelfLifeDays: 3,
    defaultCostCentavos: 1500,
  });
  productId = product.id;

  const tagumProduct = await createProduct(tagumId, {
    sku: "ROUTE-TAGUM-1",
    name: "Tagum Only Product",
    category: "Test category",
    unit: "kg",
  });
  tagumProductId = tagumProduct.id;
});

afterAll(async () => {
  await closeDatabase();
  await closeTestDb();
});

describe("session guard", () => {
  it("returns 401 on a protected route without a session", async () => {
    asUser(null);
    const response = await productsGet(get("/api/products"));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "unauthorized" } });
  });

  it("reports the authenticated session shape", async () => {
    asUser(ownerId, ORG);
    const response = await sessionGet(get("/api/auth/session"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      authenticated: true,
      user: { id: ownerId, username: "route-owner" },
      org: { id: ORG, role: "owner" },
      platformAdmin: false,
    });
    expect(body.permissions).toContain("manage_catalog");
    expect(body.memberships.map((membership: { orgId: string }) => membership.orgId)).toContain(
      tagumId,
    );
  });

  it("rejects an invalid login payload before calling Supabase", async () => {
    const response = await loginPost(post("/api/auth/login", { email: "not-an-email" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_input" } });
  });
});

describe("inventory routes", () => {
  it("lets a viewer read but not write the catalog", async () => {
    asUser(viewerId, ORG);
    const list = await productsGet(get("/api/products?all=1"));
    expect(list.status).toBe(200);
    expect((await list.json()).products.map((product: { id: string }) => product.id)).toContain(
      productId,
    );

    const write = await productsPost(
      post("/api/products", {
        sku: "ROUTE-DENIED",
        name: "Denied",
        category: "Test",
        unit: "kg",
      }),
    );
    expect(write.status).toBe(403);
    expect(await write.json()).toMatchObject({ error: { code: "forbidden" } });
  });

  it("creates, reads, pages and patches products as an owner", async () => {
    asUser(ownerId, ORG);
    const created = await productsPost(
      post("/api/products", {
        sku: "ROUTE-NEW",
        name: "Route New Vegetable",
        category: "Roots",
        unit: "kg",
        reorderPointMilli: 500,
      }),
    );
    expect(created.status).toBe(201);
    const { product } = await created.json();
    expect(product).toMatchObject({ sku: "ROUTE-NEW", category: "Roots" });

    const detail = await productGet(get(`/api/products/${product.id}`), {
      params: Promise.resolve({ id: product.id }),
    });
    expect(detail.status).toBe(200);
    expect((await detail.json()).product.id).toBe(product.id);

    const updated = await productPatch(
      patch(`/api/products/${product.id}`, { name: "Route Renamed" }),
      { params: Promise.resolve({ id: product.id }) },
    );
    expect(updated.status).toBe(200);
    expect((await updated.json()).product.name).toBe("Route Renamed");

    const page = await productsGet(get("/api/products?page=1&pageSize=25&status=all"));
    expect(page.status).toBe(200);
    const body = await page.json();
    expect(body.pagination.total).toBeGreaterThanOrEqual(2);
    expect(body.categories).toContain("Roots");
  });

  it("keeps products and movements tenant-scoped", async () => {
    asUser(ownerId, tagumId);
    const list = await productsGet(get("/api/products?all=1"));
    const ids = (await list.json()).products.map((product: { id: string }) => product.id);
    expect(ids).toContain(tagumProductId);
    expect(ids).not.toContain(productId);

    const foreign = await productGet(get(`/api/products/${productId}`), {
      params: Promise.resolve({ id: productId }),
    });
    expect(foreign.status).toBe(404);
  });

  it("records movements idempotently and rejects overdraws", async () => {
    asUser(ownerId, ORG);
    const key = `route-receive-${Date.now()}`;
    const payload = {
      type: "receive",
      productId,
      quantityMilli: 5000,
      unitCostCentavos: 1000,
      lot: { lotCode: `ROUTE-LOT-${Date.now()}` },
      idempotencyKey: key,
    };
    const first = await movementsPost(post("/api/movements", payload));
    expect(first.status).toBe(201);
    const { movement } = await first.json();

    const replay = await movementsPost(post("/api/movements", payload));
    expect(replay.status).toBe(200);
    expect((await replay.json()).duplicate).toBe(true);

    const overdraw = await movementsPost(
      post("/api/movements", {
        type: "issue",
        productId,
        lotId: movement.lotId,
        quantityMilli: 999999,
        idempotencyKey: `route-overdraw-${Date.now()}`,
      }),
    );
    expect(overdraw.status).toBe(409);
    expect(await overdraw.json()).toMatchObject({ error: { code: "insufficient_stock" } });

    const list = await movementsGet(get("/api/movements?page=1&pageSize=25"));
    expect(list.status).toBe(200);
    expect((await list.json()).movements.map((row: { id: string }) => row.id)).toContain(
      movement.id,
    );
  });

  it("returns per-item sync statuses and keeps the batch alive", async () => {
    asUser(ownerId, ORG);
    const response = await syncPost(
      post("/api/sync", {
        movements: [
          {
            type: "receive",
            productId,
            quantityMilli: 1000,
            unitCostCentavos: 900,
            lot: { lotCode: `SYNC-LOT-${Date.now()}` },
            idempotencyKey: `sync-ok-${Date.now()}`,
          },
          {
            type: "receive",
            productId: "missing-product",
            quantityMilli: 1000,
            unitCostCentavos: 900,
            lot: { lotCode: "SYNC-BAD" },
            idempotencyKey: `sync-bad-${Date.now()}`,
          },
        ],
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.results.map((row: { status: string }) => row.status)).toEqual(["synced", "error"]);
  });

  it("serves dashboard, catalog, reports and health", async () => {
    asUser(ownerId, ORG);
    for (const [handler, path] of [
      [dashboardGet, "/api/dashboard"],
      [catalogGet, "/api/catalog"],
      [reportsGet, "/api/reports?days=7"],
    ] as const) {
      const response = await handler(get(path));
      expect(response.status, path).toBe(200);
    }
    expect((await healthGet()).status).toBe(200);
    const health = await (await healthGet()).json();
    expect(health).toMatchObject({ ok: true, db: "ok" });
  });
});

describe("settings, suppliers and audit", () => {
  it("updates settings and writes an org audit entry", async () => {
    asUser(ownerId, ORG);
    const before = await settingsGet(get("/api/settings"));
    expect(before.status).toBe(200);

    const updated = await settingsPut(
      put("/api/settings", { settings: { storeName: "Route Stall" } }),
    );
    expect(updated.status).toBe(200);
    expect((await updated.json()).settings.storeName).toBe("Route Stall");

    const audit = await orgAuditGet(get("/api/org/audit?page=1&pageSize=25"));
    expect(audit.status).toBe(200);
    expect((await audit.json()).entries.map((entry: { action: string }) => entry.action)).toContain(
      "settings.update",
    );
  });

  it("creates and lists suppliers", async () => {
    asUser(ownerId, ORG);
    const created = await suppliersPost(post("/api/suppliers", { name: "Route Supplier" }));
    expect(created.status).toBe(201);
    const list = await suppliersGet(get("/api/suppliers"));
    expect(list.status).toBe(200);
    expect(
      (await list.json()).suppliers.map((supplier: { name: string }) => supplier.name),
    ).toContain("Route Supplier");
  });
});

describe("members and permissions", () => {
  it("lists members and changes a role", async () => {
    asUser(ownerId, ORG);
    const list = await membersGet(get("/api/org/members"));
    expect(list.status).toBe(200);
    expect((await list.json()).members.map((member: { userId: string }) => member.userId)).toEqual(
      expect.arrayContaining([ownerId, viewerId, staffId]),
    );

    const changed = await membersPatch(
      patch("/api/org/members", { userId: staffId, role: "manager" }),
    );
    expect(changed.status).toBe(200);
    expect((await changed.json()).member.role).toBe("manager");
  });

  it("applies and removes a permission override", async () => {
    asUser(ownerId, ORG);
    const granted = await memberPermissionsPatch(
      patch("/api/org/members/permissions", {
        userId: viewerId,
        permission: "manage_catalog",
        state: "grant",
      }),
    );
    expect(granted.status).toBe(200);
    expect((await granted.json()).permissions.effective).toContain("manage_catalog");

    asUser(viewerId, ORG);
    const allowed = await productsPost(
      post("/api/products", {
        sku: `ROUTE-GRANT-${Date.now()}`,
        name: "Granted Product",
        category: "Test",
        unit: "kg",
      }),
    );
    expect(allowed.status).toBe(201);

    asUser(ownerId, ORG);
    const revoked = await memberPermissionsPatch(
      patch("/api/org/members/permissions", {
        userId: viewerId,
        permission: "manage_catalog",
        state: "revoke",
      }),
    );
    expect(revoked.status).toBe(200);
    expect((await revoked.json()).permissions.effective).not.toContain("manage_catalog");
  });
});

describe("platform routes", () => {
  it("separates platform authority from tenant ownership", async () => {
    asUser(ownerId, ORG);
    expect((await platformOverviewGet(get("/api/platform/overview"))).status).toBe(403);

    asUser(platformId);
    const overview = await platformOverviewGet(get("/api/platform/overview"));
    expect(overview.status).toBe(200);
    expect((await platformUsersGet(get("/api/platform/users?page=1&pageSize=25"))).status).toBe(
      200,
    );
    expect((await platformOrgsGet(get("/api/platform/orgs"))).status).toBe(200);
    expect((await platformAuditGet(get("/api/platform/audit?page=1&pageSize=25"))).status).toBe(
      200,
    );
  });

  it("creates and updates an organization", async () => {
    asUser(platformId);
    const created = await platformOrgsPost(
      post("/api/platform/orgs", { name: "Route Created Org", slug: "route-created-org" }),
    );
    expect(created.status).toBe(201);
    const { organization } = await created.json();

    const updated = await platformOrgsPatch(
      patch("/api/platform/orgs", { id: organization.id, plan: "market" }),
    );
    expect(updated.status).toBe(200);
    expect((await updated.json()).organization.plan).toBe("market");
  });

  it("attaches and detaches a platform membership", async () => {
    asUser(platformId);
    const attached = await platformMembershipPost(
      post("/api/platform/memberships", { orgId: tagumId, userId: staffId, role: "viewer" }),
    );
    expect(attached.status).toBe(201);

    const detached = await platformMembershipDelete(
      del(`/api/platform/memberships?orgId=${tagumId}&userId=${staffId}`),
    );
    expect(detached.status).toBe(200);
  });
});

describe("AI provider configuration", () => {
  it("stores a key without returning it", async () => {
    asUser(ownerId, ORG);
    const created = await orgAiPost(
      post("/api/org/ai", { provider: "openai", label: "Route OpenAI", apiKey: "sk-route-test" }),
    );
    expect(created.status).toBe(201);
    const { provider } = await created.json();
    expect(provider).toMatchObject({ label: "Route OpenAI", hasKey: true });

    const list = await orgAiGet(get("/api/org/ai"));
    expect(list.status).toBe(200);
    const body = await list.json();
    expect(body.organization[0]).toMatchObject({ label: "Route OpenAI", hasKey: true });

    const removed = await orgAiDelete(del(`/api/org/ai?id=${provider.id}`));
    expect(removed.status).toBe(200);
  });
});
