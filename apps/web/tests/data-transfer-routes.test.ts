import { readFileSync } from "node:fs";
import {
  addMember,
  type BackupPayload,
  closeDatabase,
  createMovement,
  createOrganization,
  createProduct,
  createProfile,
  createSupplier,
  DEFAULT_ORG_ID,
  verifyBackupChecksum,
} from "@vis/db";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  closeTestDb,
  insertAuthUser,
  resetDb,
  sql,
} from "../../../packages/db/tests/helpers/test-db";

const authState = vi.hoisted(() => ({
  userId: null as string | null,
  email: null as string | null,
  orgId: null as string | null,
}));

vi.mock("../lib/supabase/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/supabase/session")>();
  return {
    ...actual,
    getAuthenticatedUser: async () =>
      authState.userId ? { userId: authState.userId, email: authState.email } : null,
    readActiveOrgCookie: async () => authState.orgId,
  };
});

const { POST: previewPost } = await import("../app/api/imports/preview/route");
const { POST: applyPost } = await import("../app/api/imports/apply/route");
const { GET: jobGet } = await import("../app/api/imports/[id]/route");
const { GET: templateGet } = await import("../app/api/imports/templates/[kind]/route");
const { GET: exportGet } = await import("../app/api/exports/[entity]/route");
const { GET: backupGet } = await import("../app/api/exports/backup/route");

const ORG = DEFAULT_ORG_ID;

let ownerId = "";
let managerId = "";
let viewerId = "";
let staffId = "";
let otherOrgId = "";

function asUser(userId: string | null, orgId: string | null = ORG): void {
  authState.userId = userId;
  authState.email = userId ? `${userId}@example.test` : null;
  authState.orgId = orgId;
}

function request(method: string, path: string, body?: unknown): Request {
  const headers = new Headers();
  if (body !== undefined) headers.set("content-type", "application/json");
  return new Request(`http://localhost${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function memberProfile(username: string, role: "owner" | "manager" | "viewer" | "staff") {
  const auth = await insertAuthUser(`${username}@example.test`);
  const profile = await createProfile({
    id: auth.id,
    username,
    name: username,
    email: auth.email,
  });
  await addMember(ORG, profile.id, role);
  return profile.id;
}

const PRODUCTS_CSV = [
  "schema_version,sku,barcode,name,category,unit,reorder_point_milli,shelf_life_days,default_cost_centavos,is_active",
  "1,IMP-001,,Imported Pechay,Leafy,kg,2000,3,4500,1",
].join("\r\n");

beforeAll(async () => {
  const migration = readFileSync(
    new URL("../../../supabase/migrations/0003_imports.sql", import.meta.url),
    "utf8",
  );
  await sql(migration);
  await resetDb();
  ownerId = await memberProfile("dt-owner", "owner");
  managerId = await memberProfile("dt-manager", "manager");
  viewerId = await memberProfile("dt-viewer", "viewer");
  staffId = await memberProfile("dt-staff", "staff");
  const otherOrg = await createOrganization({ name: "Tagum Stall", slug: "tagum-stall" });
  otherOrgId = otherOrg.id;
  await addMember(otherOrgId, ownerId, "owner");
  asUser(ownerId);
});

afterAll(async () => {
  await closeDatabase();
  await closeTestDb();
});

describe("import routes", () => {
  it("previews without writing and applies in one transaction", async () => {
    asUser(ownerId);
    const previewResponse = await previewPost(
      request("POST", "/api/imports/preview", { kind: "products", csv: PRODUCTS_CSV }),
    );
    expect(previewResponse.status).toBe(200);
    const preview = (await previewResponse.json()) as {
      jobId: string;
      status: string;
      counts: { rows: number; valid: number; errors: number };
      issues: unknown[];
    };
    expect(preview.jobId).toMatch(/^imp_/);
    expect(preview.status).toBe("preview_ready");
    expect(preview.counts).toMatchObject({ rows: 1, valid: 1, errors: 0 });
    expect(preview.issues).toEqual([]);
    const before = await sql<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM products WHERE sku = $1",
      ["IMP-001"],
    );
    expect(before[0]?.n).toBe(0);

    const applyResponse = await applyPost(
      request("POST", "/api/imports/apply", {
        kind: "products",
        csv: PRODUCTS_CSV,
        fileName: "products.csv",
        idempotencyKey: "dt-products-1",
      }),
    );
    expect(applyResponse.status).toBe(200);
    const applied = (await applyResponse.json()) as {
      jobId: string;
      status: string;
      replayed: boolean;
      applied: { created: number; products: number };
    };
    expect(applied.status).toBe("applied");
    expect(applied.replayed).toBe(false);
    expect(applied.applied).toMatchObject({ created: 1, products: 1 });

    const rows = await sql<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM products WHERE sku = $1 AND org_id = $2",
      ["IMP-001", ORG],
    );
    expect(rows[0]?.n).toBe(1);

    const jobResponse = await jobGet(request("GET", `/api/imports/${applied.jobId}`), {
      params: Promise.resolve({ id: applied.jobId }),
    });
    expect(jobResponse.status).toBe(200);
    const job = (await jobResponse.json()) as { status: string; counts: { valid: number } };
    expect(job.status).toBe("applied");
    expect(job.counts.valid).toBe(1);
  });

  it("returns the stored result on a retry and rejects key reuse", async () => {
    asUser(ownerId);
    const retry = await applyPost(
      request("POST", "/api/imports/apply", {
        kind: "products",
        csv: PRODUCTS_CSV,
        idempotencyKey: "dt-products-1",
      }),
    );
    expect(retry.status).toBe(200);
    const replay = (await retry.json()) as { replayed: boolean; applied: { created: number } };
    expect(replay.replayed).toBe(true);
    expect(replay.applied.created).toBe(1);
    const rows = await sql<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM products WHERE sku = $1 AND org_id = $2",
      ["IMP-001", ORG],
    );
    expect(rows[0]?.n).toBe(1);

    const reuse = await applyPost(
      request("POST", "/api/imports/apply", {
        kind: "suppliers",
        csv: "schema_version,name,contact_name,phone,notes,is_active\r\n1,Other,,,,\r\n",
        idempotencyKey: "dt-products-1",
      }),
    );
    expect(reuse.status).toBe(409);
    const body = (await reuse.json()) as { error: { code: string } };
    expect(body.error.code).toBe("idempotency_reuse");

    const duplicatePreview = await previewPost(
      request("POST", "/api/imports/preview", { kind: "products", csv: PRODUCTS_CSV }),
    );
    const previewBody = (await duplicatePreview.json()) as {
      issues: Array<{ code: string; severity: string }>;
      status: string;
    };
    expect(previewBody.status).toBe("preview_ready");
    expect(previewBody.issues.some((entry) => entry.code === "duplicate_file")).toBe(true);
  });

  it("creates a lot and an opening-balance receive movement", async () => {
    asUser(ownerId);
    await createSupplier(ORG, { name: "Jaro Veg Supply" });
    const product = await createProduct(ORG, {
      sku: "OPEN-001",
      name: "Opening Pechay",
      category: "Leafy",
      unit: "kg",
    });
    const csv = [
      "schema_version,product_sku,lot_code,received_at,expires_at,quantity_milli,unit_cost_centavos,supplier_name,note",
      "1,OPEN-001,OPEN-LOT-1,2026-12-13,2026-12-16,2500,4500,Jaro Veg Supply,Opening balance",
    ].join("\n");
    const response = await applyPost(
      request("POST", "/api/imports/apply", {
        kind: "opening_stock",
        csv,
        idempotencyKey: "dt-opening-1",
      }),
    );
    expect(response.status).toBe(200);
    const applied = (await response.json()) as {
      jobId: string;
      applied: { lots: number; movements: number };
    };
    expect(applied.applied).toMatchObject({ lots: 1, movements: 1 });

    const movements = await sql<{
      type: string;
      quantity_milli: number;
      reason: string;
      reference: string;
      occurred_at: string;
      lot_code: string;
    }>(
      `SELECT m.type, m.quantity_milli, m.reason, m.reference, m.occurred_at, l.lot_code
       FROM movements m JOIN lots l ON l.id = m.lot_id
       WHERE m.org_id = $1 AND m.product_id = $2`,
      [ORG, product.id],
    );
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      type: "receive",
      quantity_milli: 2500,
      reason: "Opening balance",
      reference: `IMPORT-${applied.jobId}`,
      occurred_at: "2026-12-13T00:00:00.000Z",
      lot_code: "OPEN-LOT-1",
    });
    const lotValue = await sql<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM lots WHERE org_id = $1 AND product_id = $2",
      [ORG, product.id],
    );
    expect(lotValue[0]?.n).toBe(1);

    // The unique lot key makes a second application impossible; the stored job
    // result must be returned instead of a duplicate error.
    const retry = await applyPost(
      request("POST", "/api/imports/apply", {
        kind: "opening_stock",
        csv,
        idempotencyKey: "dt-opening-1",
      }),
    );
    expect(retry.status).toBe(200);
    expect(((await retry.json()) as { replayed: boolean }).replayed).toBe(true);
  });

  it("rejects an overdraw with the running balance and writes nothing", async () => {
    asUser(ownerId);
    const product = await createProduct(ORG, {
      sku: "MOVE-001",
      name: "Movement Pechay",
      category: "Leafy",
      unit: "kg",
    });
    const received = await createMovement(ORG, {
      type: "receive",
      productId: product.id,
      quantityMilli: 1000,
      unitCostCentavos: 4500,
      lot: { lotCode: "MOVE-LOT-1" },
      idempotencyKey: "dt-move-receive",
    });
    const lotId = received.movement.lotId;
    const csv = [
      "schema_version,occurred_at,type,product_sku,lot_code,quantity_milli,unit_cost_centavos,reason,note,reference,idempotency_key",
      [
        "1",
        "2026-12-13T09:00:00+08:00",
        "issue",
        "MOVE-001",
        "MOVE-LOT-1",
        "-600",
        "",
        "",
        "",
        "",
        "",
      ].join(","),
      [
        "1",
        "2026-12-13T10:00:00+08:00",
        "issue",
        "MOVE-001",
        "MOVE-LOT-1",
        "-600",
        "",
        "",
        "",
        "",
        "",
      ].join(","),
    ].join("\r\n");
    const response = await applyPost(
      request("POST", "/api/imports/apply", {
        kind: "movements",
        csv,
        idempotencyKey: "dt-move-1",
      }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as {
      error: {
        code: string;
        details: {
          jobId: string;
          counts: { errors: number; valid: number };
          issues: Array<{ row: number; code: string; message: string }>;
        };
      };
    };
    expect(body.error.code).toBe("import_invalid");
    expect(body.error.details.counts).toMatchObject({ errors: 1, valid: 1 });
    const issue = body.error.details.issues.find((entry) => entry.code === "insufficient_stock");
    expect(issue?.row).toBe(3);
    expect(issue?.message).toContain("0.4");
    expect(issue?.message).toContain("-0.2");

    const movements = await sql<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM movements WHERE org_id = $1 AND lot_id = $2",
      [ORG, lotId],
    );
    expect(movements[0]?.n).toBe(1);
    const job = await sql<{ status: string; error_count: number }>(
      "SELECT status, error_count::int AS error_count FROM import_jobs WHERE id = $1",
      [body.error.details.jobId],
    );
    expect(job[0]).toMatchObject({ status: "failed", error_count: 1 });
  });

  it("serves a versioned, header-only template", async () => {
    asUser(ownerId);
    const response = await templateGet(request("GET", "/api/imports/templates/movements"), {
      params: Promise.resolve({ kind: "movements" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("content-disposition")).toContain("movements-template.csv");
    expect(response.headers.get("x-import-schema-version")).toBe("1");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const body = new TextDecoder().decode(bytes.subarray(3));
    expect(body).toContain("schema_version,occurred_at,type,product_sku,lot_code");
    expect(body.trim().split("\r\n")).toHaveLength(1);
  });

  it("enforces import, export and backup permissions", async () => {
    const viewerImport = await (async () => {
      asUser(viewerId);
      return previewPost(
        request("POST", "/api/imports/preview", { kind: "products", csv: PRODUCTS_CSV }),
      );
    })();
    expect(viewerImport.status).toBe(403);

    asUser(staffId);
    const staffExport = await exportGet(request("GET", "/api/exports/products?format=csv"), {
      params: Promise.resolve({ entity: "products" }),
    });
    expect(staffExport.status).toBe(403);

    asUser(viewerId);
    const viewerExport = await exportGet(request("GET", "/api/exports/products?format=csv"), {
      params: Promise.resolve({ entity: "products" }),
    });
    expect(viewerExport.status).toBe(200);

    asUser(viewerId);
    const viewerBackup = await backupGet(request("GET", "/api/exports/backup"));
    expect(viewerBackup.status).toBe(403);

    asUser(managerId);
    const managerBackup = await backupGet(request("GET", "/api/exports/backup"));
    expect(managerBackup.status).toBe(200);

    asUser(managerId);
    const managerPreview = await previewPost(
      request("POST", "/api/imports/preview", { kind: "products", csv: PRODUCTS_CSV }),
    );
    expect(managerPreview.status).toBe(200);
    asUser(ownerId);
  });
});

describe("export routes", () => {
  it("writes a BOM CSV with formula neutralisation and exact integers", async () => {
    asUser(ownerId);
    await createProduct(ORG, {
      sku: "EXPORT-FORMULA",
      name: '=HYPERLINK("http://evil")',
      category: "Test",
      unit: "kg",
    });
    const response = await exportGet(request("GET", "/api/exports/products?format=csv"), {
      params: Promise.resolve({ entity: "products" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("content-disposition")).toContain(".csv");
    expect(response.headers.get("x-export-schema-version")).toBe("1");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const body = new TextDecoder().decode(bytes.subarray(3));
    expect(body).toContain("schema_version,sku,barcode,name");
    expect(body).toContain('"\t=HYPERLINK(');
    expect(body).not.toContain("\r\n=HYPERLINK(");
  });

  it("writes numeric XLSX cells and a meta sheet", async () => {
    asUser(ownerId);
    const response = await exportGet(request("GET", "/api/exports/movements?format=xlsx"), {
      params: Promise.resolve({ entity: "movements" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("spreadsheetml");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(new TextDecoder().decode(bytes.subarray(0, 2))).toBe("PK");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    );
    const sheet = workbook.getWorksheet("Movements");
    expect(sheet).toBeTruthy();
    if (!sheet) throw new Error("Missing Movements sheet");
    expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    const headerValues = sheet.getRow(1).values;
    const quantityHeader = Array.isArray(headerValues)
      ? headerValues.findIndex((value) => String(value) === "quantity_milli")
      : -1;
    expect(quantityHeader).toBeGreaterThan(0);
    expect(sheet.getCell(1, quantityHeader).value).toBe("quantity_milli");
    expect(typeof sheet.getCell(2, quantityHeader).value).toBe("number");
  });

  it("includes a verifiable checksum and excludes secrets from the backup", async () => {
    asUser(ownerId);
    const response = await backupGet(request("GET", "/api/exports/backup"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("content-disposition")).toContain("_backup_");
    const payload = (await response.json()) as BackupPayload;
    expect(payload.schemaVersion).toBe(1);
    expect(payload.entities.products.length).toBeGreaterThan(0);
    expect(payload.counts.products).toBe(payload.entities.products.length);
    expect(payload.excludes.join(" ")).toContain("AI provider credentials");
    expect(verifyBackupChecksum(payload)).toBe(true);
    const text = JSON.stringify(payload);
    expect(text).not.toContain("api_key_ciphertext");
    expect(text).not.toContain('"response_json":');
    expect(text).not.toContain("password");
  });

  it("rejects an unknown entity and format", async () => {
    asUser(ownerId);
    const unknown = await exportGet(request("GET", "/api/exports/nope"), {
      params: Promise.resolve({ entity: "nope" }),
    });
    expect(unknown.status).toBe(404);
    const badFormat = await exportGet(request("GET", "/api/exports/products?format=pdf"), {
      params: Promise.resolve({ entity: "products" }),
    });
    expect(badFormat.status).toBe(400);
  });

  it("never exposes another organization's rows or jobs", async () => {
    asUser(ownerId, otherOrgId);
    const products = await exportGet(request("GET", "/api/exports/products?format=csv"), {
      params: Promise.resolve({ entity: "products" }),
    });
    expect(products.status).toBe(200);
    expect(await products.text()).not.toContain("IMP-001");

    const backup = await backupGet(request("GET", "/api/exports/backup"));
    expect(backup.status).toBe(200);
    const payload = (await backup.json()) as BackupPayload;
    expect(payload.org.id).toBe(otherOrgId);
    expect(payload.entities.products).toEqual([]);

    const jobs = await sql<{ id: string }>(
      "SELECT id FROM import_jobs WHERE org_id = $1 ORDER BY created_at LIMIT 1",
      [ORG],
    );
    expect(jobs[0]?.id).toBeTruthy();
    const otherJob = await jobGet(request("GET", `/api/imports/${jobs[0]?.id}`), {
      params: Promise.resolve({ id: jobs[0]?.id ?? "" }),
    });
    expect(otherJob.status).toBe(404);
    asUser(ownerId);
  });
});
