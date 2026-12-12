import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProduct, getDb, migrate } from "@vis/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as loginPost } from "../../app/api/auth/login/route";
import { POST as logoutPost } from "../../app/api/auth/logout/route";
import { GET as sessionGet } from "../../app/api/auth/session/route";
import { GET as catalogGet } from "../../app/api/catalog/route";
import { GET as dashboardGet } from "../../app/api/dashboard/route";
import { GET as healthGet } from "../../app/api/health/route";
import { GET as movementsGet, POST as movementsPost } from "../../app/api/movements/route";
import { GET as productGet, PATCH as productPatch } from "../../app/api/products/[id]/route";
import { GET as productsGet } from "../../app/api/products/route";
import { GET as reportsGet } from "../../app/api/reports/route";
import { GET as settingsGet, PUT as settingsPut } from "../../app/api/settings/route";
import { GET as suppliersGet, POST as suppliersPost } from "../../app/api/suppliers/route";
import { POST as syncPost } from "../../app/api/sync/route";
import { createSessionToken } from "../../lib/auth";

const testDir = mkdtempSync(join(tmpdir(), "vis-api-test-"));
process.env.DATABASE_PATH = join(testDir, "test.db");
process.env.APP_PIN = "2468";
process.env.APP_SECRET = "test-only-secret";

let sessionCookie = "";
let productId = "";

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
  const product = createProduct({
    sku: "TST-001",
    name: "Test Kangkong",
    category: "Leafy greens",
    unit: "bunch",
    reorderPointMilli: 2000,
    shelfLifeDays: 3,
    defaultCostCentavos: 1500,
  });
  productId = product.id;
  sessionCookie = `vis_session=${await createSessionToken()}`;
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
    expect(await response.json()).toEqual({ ok: true, user: { name: "Admin" } });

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
    expect(await authenticated.json()).toEqual({ authenticated: true });
  });
});

describe("GET /api/health", () => {
  it("answers without a session", async () => {
    const response = await healthGet();
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body).toMatchObject({ ok: true, version: "0.1.0", db: "ok" });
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
