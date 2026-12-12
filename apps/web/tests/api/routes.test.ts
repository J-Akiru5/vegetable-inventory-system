import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  addMember,
  createOrganization,
  createProduct,
  createUser,
  DEFAULT_ADMIN_USER_ID,
  DEFAULT_ORG_ID,
  DEFAULT_SUPERADMIN_USER_ID,
  getDb,
  migrate,
} from "@vis/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as aiChatPost } from "../../app/api/ai/chat/route";
import { POST as loginPost } from "../../app/api/auth/login/route";
import { POST as logoutPost } from "../../app/api/auth/logout/route";
import { POST as switchOrgPost } from "../../app/api/auth/org/route";
import { PATCH as profilePatch } from "../../app/api/auth/profile/route";
import { GET as sessionGet } from "../../app/api/auth/session/route";
import { GET as catalogGet } from "../../app/api/catalog/route";
import { GET as dashboardGet } from "../../app/api/dashboard/route";
import { GET as healthGet } from "../../app/api/health/route";
import { GET as movementsGet, POST as movementsPost } from "../../app/api/movements/route";
import {
  DELETE as orgAiDelete,
  GET as orgAiGet,
  POST as orgAiPost,
} from "../../app/api/org/ai/route";
import { GET as orgAuditGet } from "../../app/api/org/audit/route";
import {
  GET as memberPermissionsGet,
  PATCH as memberPermissionsPatch,
} from "../../app/api/org/members/permissions/route";
import { POST as memberPinPost } from "../../app/api/org/members/pin/route";
import { GET as membersGet, PATCH as membersPatch } from "../../app/api/org/members/route";
import { GET as platformAuditGet } from "../../app/api/platform/audit/route";
import {
  DELETE as platformMembershipDelete,
  POST as platformMembershipPost,
} from "../../app/api/platform/memberships/route";
import { GET as platformOverviewGet } from "../../app/api/platform/overview/route";
import { GET as platformUsersGet } from "../../app/api/platform/users/route";
import { GET as productGet, PATCH as productPatch } from "../../app/api/products/[id]/route";
import { GET as productsGet, POST as productsPost } from "../../app/api/products/route";
import { GET as reportsGet } from "../../app/api/reports/route";
import { GET as settingsGet, PUT as settingsPut } from "../../app/api/settings/route";
import { GET as suppliersGet, POST as suppliersPost } from "../../app/api/suppliers/route";
import { POST as syncPost } from "../../app/api/sync/route";
import { createSessionToken } from "../../lib/auth";

const testDir = mkdtempSync(join(tmpdir(), "vis-api-test-"));
process.env.DATABASE_PATH = join(testDir, "test.db");
process.env.APP_PIN = "2468";
process.env.APP_SECRET = "test-only-secret-at-least-32-characters";

let sessionCookie = "";
let viewerCookie = "";
let staffCookie = "";
let platformCookie = "";
let productId = "";
let tagumCookie = "";

function getRequest(path: string, cookie?: string): Request {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  return new Request(`http://localhost${path}`, { headers });
}

function postRequest(path: string, body: unknown, cookie?: string): Request {
  return bodyRequest("POST", path, body, cookie);
}

function putRequest(path: string, body: unknown, cookie?: string): Request {
  return bodyRequest("PUT", path, body, cookie);
}

function patchRequest(path: string, body: unknown, cookie?: string): Request {
  return bodyRequest("PATCH", path, body, cookie);
}

function deleteRequest(path: string, cookie?: string): Request {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  return new Request(`http://localhost${path}`, { method: "DELETE", headers });
}

function postRequestFromIp(path: string, body: unknown, ip: string): Request {
  const headers = new Headers({ "content-type": "application/json", "x-forwarded-for": ip });
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function bodyRequest(method: string, path: string, body: unknown, cookie?: string): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (cookie) headers.set("cookie", cookie);
  return new Request(`http://localhost${path}`, {
    method,
    headers,
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  migrate();
  const product = createProduct(DEFAULT_ORG_ID, {
    sku: "TST-001",
    name: "Test Kangkong",
    category: "Leafy greens",
    unit: "bunch",
    reorderPointMilli: 2000,
    shelfLifeDays: 3,
    defaultCostCentavos: 1500,
  });
  productId = product.id;
  const viewer = createUser({
    username: "viewer-test",
    name: "Viewer Test",
    pin: "8642",
  });
  addMember(DEFAULT_ORG_ID, viewer.id, "viewer");
  const staff = createUser({
    username: "staff-test",
    name: "Staff Test",
    pin: "1357",
  });
  addMember(DEFAULT_ORG_ID, staff.id, "staff");
  viewerCookie = `vis_session=${await createSessionToken({
    userId: viewer.id,
    orgId: DEFAULT_ORG_ID,
    sessionVersion: 0,
  })}`;
  staffCookie = `vis_session=${await createSessionToken({
    userId: staff.id,
    orgId: DEFAULT_ORG_ID,
    sessionVersion: 0,
  })}`;
  platformCookie = `vis_session=${await createSessionToken({
    userId: DEFAULT_SUPERADMIN_USER_ID,
    orgId: "",
    sessionVersion: 0,
    platformAdmin: true,
  })}`;
  sessionCookie = `vis_session=${await createSessionToken({
    userId: DEFAULT_ADMIN_USER_ID,
    orgId: DEFAULT_ORG_ID,
    sessionVersion: 0,
  })}`;
  const tagum = createOrganization({ name: "Test Tagum", slug: "test-tagum" });
  addMember(tagum.id, DEFAULT_ADMIN_USER_ID, "owner");
  tagumCookie = `vis_session=${await createSessionToken({
    userId: DEFAULT_ADMIN_USER_ID,
    orgId: tagum.id,
    sessionVersion: 0,
  })}`;
  createProduct(tagum.id, {
    sku: "TST-TAGUM-1",
    name: "Tagum Only Product",
    category: "Test category",
    unit: "kg",
  }).id;
});

afterAll(() => {
  try {
    getDb().close();
  } catch {
    // The worker may already have closed the handle.
  }
  try {
    rmSync(testDir, { recursive: true, force: true });
  } catch {
    // Windows may hold the WAL file briefly; the temp directory is disposable.
  }
});

describe("POST /api/auth/login", () => {
  it("rejects a wrong PIN with the contract error envelope", async () => {
    const response = await loginPost(postRequest("/api/auth/login", { pin: "0000" }));
    expect(response.status).toBe(401);

    const body = await response.json();
    expect(body).toMatchObject({ error: { code: "unauthorized" } });
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("sets a seven-day HttpOnly SameSite=Lax cookie for the correct PIN", async () => {
    const response = await loginPost(postRequest("/api/auth/login", { pin: "2468" }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      ok: true,
      redirectTo: "/",
      session: {
        authenticated: true,
        user: { username: "admin" },
        org: { id: DEFAULT_ORG_ID },
      },
    });
    expect(body.session.permissions).toContain("manage_members");

    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("vis_session=");
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");
    expect(setCookie.toLowerCase()).toContain("max-age=604800");
  });

  it("clears the cookie on logout", async () => {
    const response = await logoutPost();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("vis_session=");
    expect(setCookie.toLowerCase()).toContain("max-age=0");
  });
});

describe("session guard", () => {
  it("returns 401 on a protected route without a cookie", async () => {
    const response = await productsGet(getRequest("/api/products"));
    expect(response.status).toBe(401);

    const body = await response.json();
    expect(body).toMatchObject({ error: { code: "unauthorized" } });
  });

  it("reports the session state", async () => {
    const anonymous = await sessionGet(getRequest("/api/auth/session"));
    expect(await anonymous.json()).toEqual({ authenticated: false });

    const authenticated = await sessionGet(getRequest("/api/auth/session", sessionCookie));
    const session = await authenticated.json();
    expect(session).toMatchObject({
      authenticated: true,
      user: { username: "admin" },
      org: { id: DEFAULT_ORG_ID },
    });
    expect(session.permissions).toContain("manage_ai");
  });
});

describe("GET /api/health", () => {
  it("answers without a session", async () => {
    const response = await healthGet();
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body).toMatchObject({ ok: true, version: "0.2.0", db: "ok" });
    expect(typeof body.time).toBe("string");
  });
});

describe("GET /api/products", () => {
  it("returns the product shape from the contract", async () => {
    const response = await productsGet(getRequest("/api/products?status=all", sessionCookie));
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(Array.isArray(body.products)).toBe(true);

    const product = body.products.find((item: { sku: string }) => item.sku === "TST-001");
    expect(product).toMatchObject({
      sku: "TST-001",
      name: "Test Kangkong",
      category: "Leafy greens",
      unit: "bunch",
      reorderPointMilli: 2000,
      shelfLifeDays: 3,
      defaultCostCentavos: 1500,
      isActive: true,
      stockMilli: 0,
      valueCentavos: 0,
      lotCount: 0,
      nearestExpiry: null,
      status: "out",
    });
    expect(typeof product.id).toBe("string");
    expect(typeof product.createdAt).toBe("string");
    expect(typeof product.updatedAt).toBe("string");
  });

  it("rejects an unknown status filter", async () => {
    const response = await productsGet(getRequest("/api/products?status=nope", sessionCookie));
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_input");
  });

  it("paginates products with totals, categories and an empty page beyond the end", async () => {
    const first = await productsGet(getRequest("/api/products?page=1&pageSize=25", sessionCookie));
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.pagination).toMatchObject({
      page: 1,
      pageSize: 25,
      from: 1,
      hasPrevious: false,
    });
    expect(firstBody.pagination.total).toBe(firstBody.products.length);
    expect(firstBody.categories).toContain("Leafy greens");

    const beyond = await productsGet(
      getRequest("/api/products?page=99&pageSize=25", sessionCookie),
    );
    expect(beyond.status).toBe(200);
    const beyondBody = await beyond.json();
    expect(beyondBody.products).toEqual([]);
    expect(beyondBody.pagination.total).toBe(firstBody.pagination.total);
    expect(beyondBody.pagination.from).toBe(0);

    const complete = await productsGet(getRequest("/api/products?all=1", sessionCookie));
    expect(complete.status).toBe(200);
    expect((await complete.json()).products).toHaveLength(firstBody.pagination.total);

    const invalid = await productsGet(
      getRequest("/api/products?page=1&pageSize=10", sessionCookie),
    );
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.code).toBe("invalid_input");
  });
});

describe("read APIs", () => {
  it("returns the dashboard envelope", async () => {
    const response = await dashboardGet(getRequest("/api/dashboard", sessionCookie));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Object.keys(body.kpis).sort()).toEqual([
      "expiringCount",
      "inventoryValueCentavos",
      "lowStockCount",
      "movementCount7d",
      "waste7dCentavos",
    ]);
    expect(Array.isArray(body.lowStock)).toBe(true);
    expect(Array.isArray(body.expiring)).toBe(true);
    expect(Array.isArray(body.recentMovements)).toBe(true);
    expect(Array.isArray(body.categoryBreakdown)).toBe(true);
    expect(typeof body.generatedAt).toBe("string");
  });

  it("returns the catalog snapshot", async () => {
    const response = await catalogGet(getRequest("/api/catalog", sessionCookie));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Array.isArray(body.products)).toBe(true);
    expect(Array.isArray(body.lots)).toBe(true);
    expect(Array.isArray(body.suppliers)).toBe(true);
    expect(typeof body.settings).toBe("object");
    expect(typeof body.serverTime).toBe("string");
    expect(typeof body.version).toBe("string");
  });

  it("validates the reports window", async () => {
    const ok = await reportsGet(getRequest("/api/reports?days=7", sessionCookie));
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.days).toBe(7);
    expect(Array.isArray(body.movementTrend)).toBe(true);

    const bad = await reportsGet(getRequest("/api/reports?days=0", sessionCookie));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe("invalid_input");
  });

  it("returns a product detail with lots and movements", async () => {
    const response = await productGet(getRequest(`/api/products/${productId}`, sessionCookie), {
      params: Promise.resolve({ id: productId }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.product.id).toBe(productId);
    expect(Array.isArray(body.lots)).toBe(true);
    expect(Array.isArray(body.movements)).toBe(true);
  });

  it("patches a product", async () => {
    const response = await productPatch(
      patchRequest(`/api/products/${productId}`, { shelfLifeDays: 4 }, sessionCookie),
      { params: Promise.resolve({ id: productId }) },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.product.shelfLifeDays).toBe(4);
  });

  it("creates and lists suppliers", async () => {
    const created = await suppliersPost(
      postRequest(
        "/api/suppliers",
        { name: "Test Supplier", phone: "0917 000 0000" },
        sessionCookie,
      ),
    );
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.supplier).toMatchObject({
      name: "Test Supplier",
      phone: "0917 000 0000",
      contactName: null,
      notes: null,
      isActive: true,
    });

    const listed = await suppliersGet(getRequest("/api/suppliers", sessionCookie));
    expect(listed.status).toBe(200);
    const listedBody = await listed.json();
    expect(
      listedBody.suppliers.some((item: { name: string }) => item.name === "Test Supplier"),
    ).toBe(true);
  });

  it("reads and writes settings, rejecting unknown keys", async () => {
    const initial = await settingsGet(getRequest("/api/settings", sessionCookie));
    expect(initial.status).toBe(200);
    expect(typeof (await initial.json()).settings).toBe("object");

    const updated = await settingsPut(
      putRequest("/api/settings", { settings: { storeName: "Test Stall" } }, sessionCookie),
    );
    expect(updated.status).toBe(200);
    expect((await updated.json()).settings.storeName).toBe("Test Stall");

    const invalid = await settingsPut(
      putRequest("/api/settings", { settings: { notASetting: "x" } }, sessionCookie),
    );
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.code).toBe("invalid_input");
  });
});

describe("POST /api/movements", () => {
  it("rejects a waste movement with no reason", async () => {
    const response = await movementsPost(
      postRequest(
        "/api/movements",
        {
          type: "waste",
          productId,
          quantityMilli: 1000,
          idempotencyKey: "test-waste-without-reason",
        },
        sessionCookie,
      ),
    );
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error.code).toBe("invalid_input");
    const issuePaths = body.error.details.issues.map((issue: { path: string[] }) => issue.path);
    expect(issuePaths).toContainEqual(["reason"]);
  });

  it("rejects an adjust without a direction", async () => {
    const response = await movementsPost(
      postRequest(
        "/api/movements",
        {
          type: "adjust",
          productId,
          quantityMilli: 100,
          reason: "count correction",
          idempotencyKey: "test-adjust-no-direction",
        },
        sessionCookie,
      ),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_input");
  });

  it("rejects a receive without a unit cost", async () => {
    const response = await movementsPost(
      postRequest(
        "/api/movements",
        {
          type: "receive",
          productId,
          lotId: "lot-not-needed-for-validation",
          quantityMilli: 1000,
          idempotencyKey: "test-receive-without-cost",
        },
        sessionCookie,
      ),
    );
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error.code).toBe("invalid_input");
  });

  it("receives once, replays the duplicate, and rejects key reuse", async () => {
    const receive = {
      type: "receive",
      productId,
      lot: { lotCode: "TST-LOT-1" },
      quantityMilli: 5000,
      unitCostCentavos: 1500,
      idempotencyKey: "test-receive-1",
    };

    const created = await movementsPost(postRequest("/api/movements", receive, sessionCookie));
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.duplicate).toBeUndefined();
    expect(createdBody.movement).toMatchObject({
      productId,
      type: "receive",
      quantityMilli: 5000,
      unitCostCentavos: 1500,
      idempotencyKey: "test-receive-1",
    });
    expect(typeof createdBody.movement.lotId).toBe("string");

    const replay = await movementsPost(postRequest("/api/movements", receive, sessionCookie));
    expect(replay.status).toBe(200);
    const replayBody = await replay.json();
    expect(replayBody.duplicate).toBe(true);
    expect(replayBody.movement.id).toBe(createdBody.movement.id);

    const reuse = await movementsPost(
      postRequest("/api/movements", { ...receive, quantityMilli: 6000 }, sessionCookie),
    );
    expect(reuse.status).toBe(409);
    expect((await reuse.json()).error.code).toBe("idempotency_reuse");
  });

  it("issues stock FEFO and lists the ledger", async () => {
    const issued = await movementsPost(
      postRequest(
        "/api/movements",
        {
          type: "issue",
          productId,
          quantityMilli: 2000,
          idempotencyKey: "test-issue-1",
        },
        sessionCookie,
      ),
    );
    expect(issued.status).toBe(201);
    const issuedBody = await issued.json();
    expect(issuedBody.movement.quantityMilli).toBe(-2000);

    const listed = await movementsGet(
      getRequest(`/api/movements?productId=${productId}&limit=10`, sessionCookie),
    );
    expect(listed.status).toBe(200);
    const listedBody = await listed.json();
    expect(listedBody.movements.length).toBeGreaterThanOrEqual(2);

    const rejected = await movementsGet(
      getRequest(`/api/movements?limit=10&type=nonsense`, sessionCookie),
    );
    expect(rejected.status).toBe(400);
  });

  it("paginates the ledger and applies filters per page", async () => {
    const first = await movementsGet(
      getRequest("/api/movements?page=1&pageSize=25", sessionCookie),
    );
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.pagination).toMatchObject({
      page: 1,
      pageSize: 25,
      from: 1,
      hasPrevious: false,
    });
    expect(firstBody.pagination.total).toBeGreaterThanOrEqual(2);
    expect(firstBody.movements.length).toBe(Math.min(firstBody.pagination.total, 25));

    const beyond = await movementsGet(
      getRequest("/api/movements?page=99&pageSize=25", sessionCookie),
    );
    expect(beyond.status).toBe(200);
    const beyondBody = await beyond.json();
    expect(beyondBody.movements).toEqual([]);
    expect(beyondBody.pagination.total).toBe(firstBody.pagination.total);
    expect(beyondBody.pagination.from).toBe(0);

    const receives = await movementsGet(
      getRequest("/api/movements?type=receive&page=1&pageSize=25", sessionCookie),
    );
    const receivesBody = await receives.json();
    expect(receivesBody.pagination.total).toBeGreaterThanOrEqual(1);
    expect(
      receivesBody.movements.every((movement: { type: string }) => movement.type === "receive"),
    ).toBe(true);

    const filteredBeyond = await movementsGet(
      getRequest("/api/movements?type=receive&page=99&pageSize=25", sessionCookie),
    );
    const filteredBeyondBody = await filteredBeyond.json();
    expect(filteredBeyondBody.movements).toEqual([]);
    expect(filteredBeyondBody.pagination.total).toBe(receivesBody.pagination.total);

    const invalidPage = await movementsGet(
      getRequest("/api/movements?page=0&pageSize=25", sessionCookie),
    );
    expect(invalidPage.status).toBe(400);

    const invalidSize = await movementsGet(
      getRequest("/api/movements?page=1&pageSize=33", sessionCookie),
    );
    expect(invalidSize.status).toBe(400);
  });
});

describe("POST /api/sync", () => {
  it("reports each queued movement independently", async () => {
    const response = await syncPost(
      postRequest(
        "/api/sync",
        {
          movements: [
            {
              type: "issue",
              productId,
              quantityMilli: 1000,
              idempotencyKey: "test-sync-issue-1",
            },
            {
              type: "waste",
              productId,
              quantityMilli: 1000,
              idempotencyKey: "test-sync-waste-no-reason",
            },
            {
              type: "issue",
              productId,
              quantityMilli: 999_000,
              idempotencyKey: "test-sync-insufficient",
            },
          ],
        },
        sessionCookie,
      ),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(typeof body.serverTime).toBe("string");
    expect(body.results.map((result: { status: string }) => result.status)).toEqual([
      "synced",
      "error",
      "conflict",
    ]);
    expect(body.results[0].movement.idempotencyKey).toBe("test-sync-issue-1");
    expect(body.results[0].idempotencyKey).toBe("test-sync-issue-1");
  });

  it("rejects a batch larger than 50", async () => {
    const movements = Array.from({ length: 51 }, (_, index) => ({
      type: "issue",
      productId,
      quantityMilli: 1000,
      idempotencyKey: `test-batch-${index}`,
    }));
    const response = await syncPost(postRequest("/api/sync", { movements }, sessionCookie));
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_input");
  });
});

describe("tenancy and RBAC", () => {
  it("lets a viewer read but not create catalog records", async () => {
    const list = await productsGet(getRequest("/api/products", viewerCookie));
    expect(list.status).toBe(200);

    const create = await productsPost(
      postRequest(
        "/api/products",
        { sku: "VIEWER-1", name: "Nope", category: "Test", unit: "kg" },
        viewerCookie,
      ),
    );
    expect(create.status).toBe(403);
    expect((await create.json()).error.code).toBe("forbidden");
  });

  it("lets staff record movements but not manage the catalog", async () => {
    const create = await productsPost(
      postRequest(
        "/api/products",
        { sku: "STAFF-1", name: "Nope", category: "Test", unit: "kg" },
        staffCookie,
      ),
    );
    expect(create.status).toBe(403);

    const issue = await movementsPost(
      postRequest(
        "/api/movements",
        { type: "issue", productId, quantityMilli: 100, idempotencyKey: "staff-issue-1" },
        staffCookie,
      ),
    );
    expect(issue.status).toBe(201);
    expect((await issue.json()).movement.createdBy).toBe("Staff Test");
  });

  it("scopes products to the active organization", async () => {
    const jaro = await (await productsGet(getRequest("/api/products", sessionCookie))).json();
    expect(jaro.products.some((item: { sku: string }) => item.sku === "TST-001")).toBe(true);
    expect(jaro.products.some((item: { sku: string }) => item.sku === "TST-TAGUM-1")).toBe(false);

    const tagum = await (await productsGet(getRequest("/api/products", tagumCookie))).json();
    expect(tagum.products.some((item: { sku: string }) => item.sku === "TST-TAGUM-1")).toBe(true);
    expect(tagum.products.some((item: { sku: string }) => item.sku === "TST-001")).toBe(false);
  });

  it("switches organization only for a real membership", async () => {
    const switched = await switchOrgPost(
      postRequest("/api/auth/org", { orgId: "not-a-membership" }, sessionCookie),
    );
    expect(switched.status).toBe(403);

    const memberships = await (
      await sessionGet(getRequest("/api/auth/session", sessionCookie))
    ).json();
    const target = memberships.memberships.find(
      (entry: { orgSlug: string }) => entry.orgSlug === "test-tagum",
    );
    expect(target).toBeTruthy();
    const ok = await switchOrgPost(
      postRequest("/api/auth/org", { orgId: target.orgId }, sessionCookie),
    );
    expect(ok.status).toBe(200);
    expect((await ok.json()).session.org.id).toBe(target.orgId);
  });

  it("guards the member list with manage_members", async () => {
    const denied = await membersGet(getRequest("/api/org/members", viewerCookie));
    expect(denied.status).toBe(403);
    const allowed = await membersGet(getRequest("/api/org/members", sessionCookie));
    expect(allowed.status).toBe(200);
    expect(Array.isArray((await allowed.json()).members)).toBe(true);
  });
});

describe("super admin and AI configuration", () => {
  it("guards platform routes with platform authority", async () => {
    const denied = await platformOverviewGet(getRequest("/api/platform/overview", sessionCookie));
    expect(denied.status).toBe(403);

    const allowed = await platformOverviewGet(getRequest("/api/platform/overview", platformCookie));
    expect(allowed.status).toBe(200);
    const body = await allowed.json();
    expect(body.counts.organizations).toBeGreaterThanOrEqual(2);
  });

  it("paginates platform users and the platform audit trail", async () => {
    const users = await platformUsersGet(
      getRequest("/api/platform/users?page=1&pageSize=25", platformCookie),
    );
    expect(users.status).toBe(200);
    const usersBody = await users.json();
    expect(usersBody.pagination).toMatchObject({
      page: 1,
      pageSize: 25,
      from: 1,
      hasPrevious: false,
    });
    expect(usersBody.pagination.total).toBeGreaterThanOrEqual(2);
    expect(usersBody.users.length).toBe(Math.min(usersBody.pagination.total, 25));

    const usersBeyond = await platformUsersGet(
      getRequest("/api/platform/users?page=99&pageSize=25", platformCookie),
    );
    const usersBeyondBody = await usersBeyond.json();
    expect(usersBeyondBody.users).toEqual([]);
    expect(usersBeyondBody.pagination.total).toBe(usersBody.pagination.total);

    const directory = await platformUsersGet(
      getRequest("/api/platform/users?all=1", platformCookie),
    );
    expect((await directory.json()).users).toHaveLength(usersBody.pagination.total);

    const audit = await platformAuditGet(
      getRequest("/api/platform/audit?page=1&pageSize=25", platformCookie),
    );
    expect(audit.status).toBe(200);
    const auditBody = await audit.json();
    expect(auditBody.pagination).toMatchObject({ page: 1, pageSize: 25, from: 1 });
    expect(auditBody.pagination.total).toBeGreaterThan(0);
    expect(auditBody.entries.length).toBe(Math.min(auditBody.pagination.total, 25));

    const auditBeyond = await platformAuditGet(
      getRequest("/api/platform/audit?page=99&pageSize=25", platformCookie),
    );
    const auditBeyondBody = await auditBeyond.json();
    expect(auditBeyondBody.entries).toEqual([]);
    expect(auditBeyondBody.pagination.total).toBe(auditBody.pagination.total);

    const denied = await platformAuditGet(getRequest("/api/platform/audit"));
    expect(denied.status).toBe(401);
  });

  it("rejects a public plain-HTTP provider URL", async () => {
    const response = await orgAiPost(
      postRequest(
        "/api/org/ai",
        {
          provider: "openai-compatible",
          label: "Unsafe HTTP",
          model: "test",
          baseUrl: "http://example.com/v1",
          apiKey: "sk-test-12345678",
        },
        sessionCookie,
      ),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_input");
  });

  it("stores an encrypted AI key and never returns it", async () => {
    const created = await orgAiPost(
      postRequest(
        "/api/org/ai",
        {
          provider: "openai",
          label: "Test OpenAI",
          model: "gpt-4o-mini",
          baseUrl: "https://api.openai.com/v1",
          apiKey: "sk-test-12345678",
        },
        sessionCookie,
      ),
    );
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.provider.hasKey).toBe(true);
    expect(createdBody.provider.keyLast4).toBe("5678");
    expect(createdBody.provider.apiKey).toBeUndefined();

    const listed = await orgAiGet(getRequest("/api/org/ai", sessionCookie));
    expect(listed.status).toBe(200);
    const listedBody = await listed.json();
    const config = listedBody.organization.find(
      (entry: { label: string }) => entry.label === "Test OpenAI",
    );
    expect(config.hasKey).toBe(true);
    expect(config.keyLast4).toBe("5678");
    expect(config.apiKey).toBeUndefined();
    expect(config.apiKeyCiphertext).toBeUndefined();

    const denied = await orgAiGet(getRequest("/api/org/ai", viewerCookie));
    expect(denied.status).toBe(403);
    const removed = await orgAiDelete(
      getRequest(`/api/org/ai?id=${encodeURIComponent(config.id)}`, sessionCookie),
    );
    expect(removed.status).toBe(200);
  });
});

describe("AI assistant", () => {
  it("answers locally when no provider is configured and allows viewers", async () => {
    const response = await aiChatPost(
      postRequest(
        "/api/ai/chat",
        { messages: [{ role: "user", content: "What is low on stock?" }], locale: "en" },
        sessionCookie,
      ),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.local).toBe(true);
    expect(body.fallbackReason).toBe("no_provider");
    expect(body.content.length).toBeGreaterThan(20);

    const viewer = await aiChatPost(
      postRequest(
        "/api/ai/chat",
        { messages: [{ role: "user", content: "What expires soon?" }], locale: "tl" },
        viewerCookie,
      ),
    );
    expect(viewer.status).toBe(200);
  });
});

describe("member roles", () => {
  it("keeps a member from changing their own role", async () => {
    const response = await membersPatch(
      patchRequest(
        "/api/org/members",
        { userId: DEFAULT_ADMIN_USER_ID, role: "viewer" },
        sessionCookie,
      ),
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("conflict");
  });
});

describe("member permission overrides", () => {
  it("grants and resets a permission without changing the role", async () => {
    const members = await (await membersGet(getRequest("/api/org/members", sessionCookie))).json();
    const viewer = members.members.find((member: { role: string }) => member.role === "viewer");
    expect(viewer).toBeTruthy();

    const before = await memberPermissionsGet(
      getRequest(`/api/org/members/permissions?userId=${viewer.userId}`, sessionCookie),
    );
    expect(before.status).toBe(200);
    expect((await before.json()).permissions.effective).not.toContain("manage_catalog");

    const granted = await memberPermissionsPatch(
      patchRequest(
        "/api/org/members/permissions",
        { userId: viewer.userId, permission: "manage_catalog", state: "grant" },
        sessionCookie,
      ),
    );
    expect(granted.status).toBe(200);
    const grantedBody = await granted.json();
    expect(grantedBody.permissions.effective).toContain("manage_catalog");
    expect(grantedBody.permissions.role).toBe("viewer");
    expect(grantedBody.permissions.overrides).toContainEqual({
      permission: "manage_catalog",
      state: "grant",
    });

    const reset = await memberPermissionsPatch(
      patchRequest(
        "/api/org/members/permissions",
        { userId: viewer.userId, permission: "manage_catalog", state: "default" },
        sessionCookie,
      ),
    );
    expect((await reset.json()).permissions.effective).not.toContain("manage_catalog");
  });

  it("refuses to revoke manage_members from the last owner", async () => {
    const response = await memberPermissionsPatch(
      patchRequest(
        "/api/org/members/permissions",
        { userId: DEFAULT_ADMIN_USER_ID, permission: "manage_members", state: "revoke" },
        sessionCookie,
      ),
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("conflict");
  });

  it("denies permission editing to viewers", async () => {
    const members = await (await membersGet(getRequest("/api/org/members", sessionCookie))).json();
    const viewer = members.members.find((member: { role: string }) => member.role === "viewer");
    const response = await memberPermissionsGet(
      getRequest(`/api/org/members/permissions?userId=${viewer.userId}`, viewerCookie),
    );
    expect(response.status).toBe(403);
  });
});

describe("organization audit trail", () => {
  it("is readable by owners and denied to viewers", async () => {
    const denied = await orgAuditGet(getRequest("/api/org/audit", viewerCookie));
    expect(denied.status).toBe(403);

    const allowed = await orgAuditGet(getRequest("/api/org/audit?limit=20", sessionCookie));
    expect(allowed.status).toBe(200);
    const body = await allowed.json();
    expect(Array.isArray(body.entries)).toBe(true);
    expect(body.entries.length).toBeGreaterThan(0);
    expect(body.entries[0]).toHaveProperty("action");
  });

  it("paginates the organization audit trail and returns an empty page beyond the end", async () => {
    const first = await orgAuditGet(getRequest("/api/org/audit?page=1&pageSize=25", sessionCookie));
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.pagination).toMatchObject({
      page: 1,
      pageSize: 25,
      from: 1,
      hasPrevious: false,
    });
    expect(firstBody.pagination.total).toBeGreaterThan(0);
    expect(firstBody.entries.length).toBe(Math.min(firstBody.pagination.total, 25));

    const beyond = await orgAuditGet(
      getRequest("/api/org/audit?page=99&pageSize=25", sessionCookie),
    );
    const beyondBody = await beyond.json();
    expect(beyondBody.entries).toEqual([]);
    expect(beyondBody.pagination.total).toBe(firstBody.pagination.total);

    const invalid = await orgAuditGet(
      getRequest("/api/org/audit?page=1&pageSize=30", sessionCookie),
    );
    expect(invalid.status).toBe(400);
  });
});
it("throttles repeated failures without locking another client", async () => {
  for (let index = 0; index < 5; index += 1) {
    const response = await loginPost(
      postRequestFromIp("/api/auth/login", { username: "admin", pin: "0000" }, "203.0.113.10"),
    );
    expect(response.status).toBe(401);
  }
  const locked = await loginPost(
    postRequestFromIp("/api/auth/login", { username: "admin", pin: "2468" }, "203.0.113.10"),
  );
  expect(locked.status).toBe(429);
  expect((await locked.json()).error.code).toBe("too_many_attempts");

  const otherClient = await loginPost(
    postRequestFromIp("/api/auth/login", { username: "admin", pin: "2468" }, "203.0.113.11"),
  );
  expect(otherClient.status).toBe(200);
});

describe("PATCH /api/auth/profile", () => {
  it("changes the PIN only with the current PIN and restores it", async () => {
    const wrong = await profilePatch(
      patchRequest("/api/auth/profile", { currentPin: "0000", newPin: "13579" }, sessionCookie),
    );
    expect(wrong.status).toBe(401);

    const changed = await profilePatch(
      patchRequest("/api/auth/profile", { currentPin: "2468", newPin: "13579" }, sessionCookie),
    );
    expect(changed.status).toBe(200);
    const rotatedCookie = changed.headers.get("set-cookie")?.split(";")[0] ?? sessionCookie;
    expect(rotatedCookie).not.toBe(sessionCookie);

    const stale = await dashboardGet(getRequest("/api/dashboard", sessionCookie));
    expect(stale.status).toBe(401);
    const refreshed = await dashboardGet(getRequest("/api/dashboard", rotatedCookie));
    expect(refreshed.status).toBe(200);

    const oldLogin = await loginPost(
      postRequest("/api/auth/login", { username: "admin", pin: "2468" }),
    );
    expect(oldLogin.status).toBe(401);

    const newLogin = await loginPost(
      postRequest("/api/auth/login", { username: "admin", pin: "13579" }),
    );
    expect(newLogin.status).toBe(200);

    const restored = await profilePatch(
      patchRequest("/api/auth/profile", { currentPin: "13579", newPin: "2468" }, rotatedCookie),
    );
    expect(restored.status).toBe(200);
    sessionCookie = restored.headers.get("set-cookie")?.split(";")[0] ?? rotatedCookie;
  });
});

describe("member PIN reset", () => {
  it("lets an owner reset a member PIN and restores it", async () => {
    const members = await (await membersGet(getRequest("/api/org/members", sessionCookie))).json();
    const viewer = members.members.find((member: { role: string }) => member.role === "viewer");
    const changed = await memberPinPost(
      postRequest("/api/org/members/pin", { userId: viewer.userId, pin: "1122" }, sessionCookie),
    );
    expect(changed.status).toBe(200);

    const stale = await dashboardGet(getRequest("/api/dashboard", viewerCookie));
    expect(stale.status).toBe(401);

    const login = await loginPost(
      postRequest("/api/auth/login", { username: "viewer-test", pin: "1122" }),
    );
    expect(login.status).toBe(200);

    const restored = await memberPinPost(
      postRequest("/api/org/members/pin", { userId: viewer.userId, pin: "8642" }, sessionCookie),
    );
    expect(restored.status).toBe(200);
  });
});

describe("platform membership management", () => {
  it("attaches an existing account to another organization and detaches it", async () => {
    const target = createOrganization({ name: "Attach Target", slug: "attach-target" });
    const attached = await platformMembershipPost(
      postRequest(
        "/api/platform/memberships",
        { userId: DEFAULT_ADMIN_USER_ID, orgId: target.id, role: "manager" },
        platformCookie,
      ),
    );
    expect(attached.status).toBe(201);
    expect((await attached.json()).member.role).toBe("manager");

    const users = await (
      await platformUsersGet(getRequest("/api/platform/users", platformCookie))
    ).json();
    const admin = users.users.find((user: { id: string }) => user.id === DEFAULT_ADMIN_USER_ID);
    expect(admin.memberships).toContainEqual(
      expect.objectContaining({ orgId: target.id, role: "manager" }),
    );

    const detached = await platformMembershipDelete(
      deleteRequest(
        `/api/platform/memberships?userId=${DEFAULT_ADMIN_USER_ID}&orgId=${target.id}`,
        platformCookie,
      ),
    );
    expect(detached.status).toBe(200);
  });

  it("refuses to detach the last owner and denies tenant users", async () => {
    const target = createOrganization({ name: "Owner Target", slug: "owner-target" });
    const attached = await platformMembershipPost(
      postRequest(
        "/api/platform/memberships",
        { userId: DEFAULT_ADMIN_USER_ID, orgId: target.id, role: "owner" },
        platformCookie,
      ),
    );
    expect(attached.status).toBe(201);

    const denied = await platformMembershipDelete(
      deleteRequest(
        `/api/platform/memberships?userId=${DEFAULT_ADMIN_USER_ID}&orgId=${target.id}`,
        platformCookie,
      ),
    );
    expect(denied.status).toBe(409);

    const tenantAttempt = await platformMembershipPost(
      postRequest(
        "/api/platform/memberships",
        { userId: DEFAULT_ADMIN_USER_ID, orgId: target.id, role: "owner" },
        sessionCookie,
      ),
    );
    expect(tenantAttempt.status).toBe(403);
  });
});
