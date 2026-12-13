import { readFileSync } from "node:fs";
import {
  addMember,
  closeDatabase,
  createMovement,
  createOrganization,
  createProduct,
  createProfile,
  createSupplier,
  DEFAULT_ORG_ID,
  issueDocument,
} from "@vis/db";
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

const { GET: documentsGet, POST: documentsPost } = await import("../app/api/documents/route");
const { GET: documentGet } = await import("../app/api/documents/[id]/route");
const { POST: voidPost } = await import("../app/api/documents/[id]/void/route");
const { POST: reprintPost } = await import("../app/api/documents/[id]/reprint/route");
const { POST: printPost } = await import("../app/api/documents/[id]/print/route");
const { GET: pdfGet } = await import("../app/api/documents/[id]/pdf/route");

const ORG = DEFAULT_ORG_ID;

let ownerId = "";
let staffId = "";
let viewerId = "";
let otherOwnerId = "";
let otherOrgId = "";
let pechayId = "";
let tomatoId = "";
let supplierId = "";
let mReceive1 = "";
let mReceive2 = "";
let mIssue = "";
let mWaste = "";
let mAdjust = "";
let mReturn = "";
let grnId = "";
let grnNumber = "";
let issId = "";
let issNumber = "";
let reissuedGrnId = "";
let foreignDocumentId = "";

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

function routeContext(id: string) {
  return { params: Promise.resolve({ id }) };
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
  const migration = readFileSync(
    new URL("../../../supabase/migrations/0002_documents.sql", import.meta.url),
    "utf8",
  );
  await sql(migration);
  await resetDb();

  ownerId = (await makeProfile("doc-owner", "Doc Owner")).id;
  staffId = (await makeProfile("doc-staff", "Doc Staff")).id;
  viewerId = (await makeProfile("doc-viewer", "Doc Viewer")).id;
  otherOwnerId = (await makeProfile("doc-other-owner", "Other Owner")).id;

  await addMember(ORG, ownerId, "owner");
  await addMember(ORG, staffId, "staff");
  await addMember(ORG, viewerId, "viewer");

  const otherOrg = await createOrganization({ name: "Docs Other", slug: "docs-other" });
  otherOrgId = otherOrg.id;
  await addMember(otherOrgId, otherOwnerId, "owner");

  const supplier = await createSupplier(ORG, { name: "Docs Vegetable Trading" });
  supplierId = supplier.id;

  const pechay = await createProduct(ORG, {
    sku: "DOC-001",
    name: "Pechay",
    category: "Leafy",
    unit: "kg",
    defaultCostCentavos: 4500,
  });
  pechayId = pechay.id;

  const tomato = await createProduct(ORG, {
    sku: "DOC-002",
    name: "Tomatoes",
    category: "Fruiting",
    unit: "kg",
    defaultCostCentavos: 6000,
  });
  tomatoId = tomato.id;

  const receive1 = await createMovement(ORG, {
    type: "receive",
    productId: pechayId,
    lot: { lotCode: "DOC-L-0412", supplierId, expiresAt: "2026-12-16T00:00:00.000Z" },
    quantityMilli: 2500,
    unitCostCentavos: 4500,
    reference: "DR-88421",
    idempotencyKey: "doc-test-receive-1",
    createdBy: "Doc Staff",
  });
  mReceive1 = receive1.movement.id;
  const lotId = receive1.movement.lotId as string;

  const receive2 = await createMovement(ORG, {
    type: "receive",
    productId: tomatoId,
    lot: { lotCode: "DOC-L-0418", supplierId, expiresAt: "2026-12-18T00:00:00.000Z" },
    quantityMilli: 1000,
    unitCostCentavos: 6000,
    idempotencyKey: "doc-test-receive-2",
    createdBy: "Doc Staff",
  });
  mReceive2 = receive2.movement.id;

  const issue = await createMovement(ORG, {
    type: "issue",
    productId: pechayId,
    lotId,
    quantityMilli: 500,
    reason: "Transfer to stall 2",
    idempotencyKey: "doc-test-issue",
    createdBy: "Doc Staff",
  });
  mIssue = issue.movement.id;

  const waste = await createMovement(ORG, {
    type: "waste",
    productId: pechayId,
    lotId,
    quantityMilli: 250,
    reason: "Wilting / trim",
    idempotencyKey: "doc-test-waste",
    createdBy: "Doc Staff",
  });
  mWaste = waste.movement.id;

  const adjust = await createMovement(ORG, {
    type: "adjust",
    productId: pechayId,
    lotId,
    quantityMilli: 100,
    direction: "out",
    reason: "Count correction",
    idempotencyKey: "doc-test-adjust",
    createdBy: "Doc Staff",
  });
  mAdjust = adjust.movement.id;

  const returned = await createMovement(ORG, {
    type: "return",
    productId: pechayId,
    lotId,
    quantityMilli: 300,
    reason: "Customer return",
    idempotencyKey: "doc-test-return",
    createdBy: "Doc Staff",
  });
  mReturn = returned.movement.id;

  const otherProduct = await createProduct(otherOrgId, {
    sku: "DOC-OTHER-1",
    name: "Other Cabbage",
    category: "Leafy",
    unit: "kg",
  });
  const otherReceive = await createMovement(otherOrgId, {
    type: "receive",
    productId: otherProduct.id,
    lot: { lotCode: "OTHER-L-1" },
    quantityMilli: 1000,
    unitCostCentavos: 2500,
    idempotencyKey: "doc-test-other-receive",
    createdBy: "Other Owner",
  });
  const foreign = await issueDocument(otherOrgId, {
    movementId: otherReceive.movement.id,
    createdBy: "Other Owner",
  });
  foreignDocumentId = foreign.document.id;
});

afterAll(async () => {
  await closeDatabase();
  await closeTestDb();
});

describe("document issuance", () => {
  it("issues a GRN from a receive, freezes the snapshot and replays idempotently", async () => {
    asUser(staffId, ORG);
    const first = await documentsPost(post("/api/documents", { movementId: mReceive1 }));
    expect(first.status).toBe(201);
    const body = await first.json();
    const document = body.document;

    expect(document.type).toBe("grn");
    expect(document.number).toMatch(/^GRN-\d{4}-000001$/);
    expect(document.status).toBe("issued");
    expect(document.totalCentavos).toBe(11250);
    expect(document.supplierName).toBe("Docs Vegetable Trading");
    expect(document.productName).toBe("Pechay");
    expect(document.quantityMilli).toBe(2500);
    expect(document.snapshot.document.disclaimer).toBe(
      "Internal record — not an official invoice. Not valid for claim of input tax.",
    );
    expect(document.snapshot.lines[0]).toMatchObject({
      description: "Pechay",
      sku: "DOC-001",
      unit: "kg",
      quantityMilli: 2500,
      unitCostCentavos: 4500,
      lineTotalCentavos: 11250,
      lotCode: "DOC-L-0412",
    });
    expect(document.snapshot.supplier.name).toBe("Docs Vegetable Trading");
    expect(document.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(document.events.map((event: { type: string }) => event.type)).toEqual([
      "number_allocated",
      "issued",
    ]);

    grnId = document.id;
    grnNumber = document.number;

    const replay = await documentsPost(post("/api/documents", { movementId: mReceive1 }));
    expect(replay.status).toBe(200);
    const replayBody = await replay.json();
    expect(replayBody.duplicate).toBe(true);
    expect(replayBody.document.id).toBe(grnId);
    expect(replayBody.document.number).toBe(grnNumber);
  });

  it("allocates one series per type with the right prefix", async () => {
    asUser(staffId, ORG);
    const cases: Array<[string, RegExp, string]> = [
      [mReceive2, /^GRN-\d{4}-000002$/, "grn"],
      [mIssue, /^ISS-\d{4}-000001$/, "issue"],
      [mWaste, /^WST-\d{4}-000001$/, "waste"],
      [mAdjust, /^ADJ-\d{4}-000001$/, "adjust"],
      [mReturn, /^RET-\d{4}-000001$/, "return"],
    ];
    for (const [movementId, pattern, type] of cases) {
      const response = await documentsPost(post("/api/documents", { movementId }));
      expect(response.status).toBe(201);
      const { document } = await response.json();
      expect(document.number).toMatch(pattern);
      expect(document.type).toBe(type);
      if (type === "issue") {
        issId = document.id;
        issNumber = document.number;
      }
    }
  });

  it("rejects issuance without the record_movements permission", async () => {
    asUser(viewerId, ORG);
    const response = await documentsPost(post("/api/documents", { movementId: mReceive1 }));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "forbidden" } });
  });

  it("requires a movement id", async () => {
    asUser(staffId, ORG);
    const response = await documentsPost(post("/api/documents", {}));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_input" } });
  });
});

describe("document reads", () => {
  it("lists documents with pagination and filters", async () => {
    asUser(viewerId, ORG);
    const list = await documentsGet(get("/api/documents?page=1&pageSize=25"));
    expect(list.status).toBe(200);
    const body = await list.json();
    expect(body.documents.length).toBeGreaterThanOrEqual(6);
    expect(body.pagination.total).toBeGreaterThanOrEqual(6);
    expect(body.pagination.page).toBe(1);

    const byType = await documentsGet(get("/api/documents?type=grn&pageSize=25"));
    const byTypeBody = await byType.json();
    expect(
      byTypeBody.documents.every((document: { type: string }) => document.type === "grn"),
    ).toBe(true);

    const byMovement = await documentsGet(get(`/api/documents?movementId=${mIssue}`));
    const byMovementBody = await byMovement.json();
    expect(byMovementBody.documents).toHaveLength(1);
    expect(byMovementBody.documents[0].id).toBe(issId);

    const invalid = await documentsGet(get("/api/documents?type=invoice"));
    expect(invalid.status).toBe(400);
  });

  it("returns lines and the append-only event trail", async () => {
    asUser(viewerId, ORG);
    const response = await documentGet(get(`/api/documents/${grnId}`), routeContext(grnId));
    expect(response.status).toBe(200);
    const { document } = await response.json();
    expect(document.number).toBe(grnNumber);
    expect(document.lines).toHaveLength(1);
    expect(document.lines[0].movementId).toBe(mReceive1);
    expect(document.events.map((event: { type: string }) => event.type)).toEqual([
      "number_allocated",
      "issued",
    ]);
  });

  it("keeps documents tenant-scoped", async () => {
    asUser(ownerId, ORG);
    const foreign = await documentGet(
      get(`/api/documents/${foreignDocumentId}`),
      routeContext(foreignDocumentId),
    );
    expect(foreign.status).toBe(404);

    const list = await documentsGet(get("/api/documents?pageSize=100"));
    const body = await list.json();
    expect(body.documents.map((document: { id: string }) => document.id)).not.toContain(
      foreignDocumentId,
    );

    asUser(otherOwnerId, otherOrgId);
    const ownList = await documentsGet(get("/api/documents"));
    const ownBody = await ownList.json();
    expect(ownBody.documents[0].id).toBe(foreignDocumentId);
  });
});

describe("void and reissue", () => {
  it("requires a manager-or-higher role and a reason, keeps the number, and reissues", async () => {
    asUser(staffId, ORG);
    const staffVoid = await voidPost(
      post(`/api/documents/${grnId}/void`, { reason: "Wrong weight" }),
      routeContext(grnId),
    );
    expect(staffVoid.status).toBe(403);

    asUser(ownerId, ORG);
    const missingReason = await voidPost(
      post(`/api/documents/${grnId}/void`, { reason: "  " }),
      routeContext(grnId),
    );
    expect(missingReason.status).toBe(400);

    const voided = await voidPost(
      post(`/api/documents/${grnId}/void`, { reason: "Wrong weight" }),
      routeContext(grnId),
    );
    expect(voided.status).toBe(200);
    const voidedDocument = (await voided.json()).document;
    expect(voidedDocument.status).toBe("void");
    expect(voidedDocument.number).toBe(grnNumber);
    expect(voidedDocument.voidReason).toBe("Wrong weight");
    expect(voidedDocument.voidedBy).toBe("Doc Owner");
    expect(voidedDocument.snapshot.document.status).toBe("issued");
    expect(voidedDocument.events.map((event: { type: string }) => event.type)).toContain("voided");

    const again = await voidPost(
      post(`/api/documents/${grnId}/void`, { reason: "Twice" }),
      routeContext(grnId),
    );
    expect(again.status).toBe(409);

    const replacement = await documentsPost(post("/api/documents", { movementId: mReceive1 }));
    expect(replacement.status).toBe(201);
    const replacementDocument = (await replacement.json()).document;
    expect(replacementDocument.id).not.toBe(grnId);
    expect(replacementDocument.number).toMatch(/^GRN-\d{4}-000003$/);
    reissuedGrnId = replacementDocument.id;
  });
});

describe("reprint, print log and PDF", () => {
  it("increments reprint_count, logs events and refuses a viewer", async () => {
    asUser(staffId, ORG);
    const first = await reprintPost(
      post(`/api/documents/${issId}/reprint`, {}),
      routeContext(issId),
    );
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.copyNumber).toBe(1);
    expect(firstBody.document.reprintCount).toBe(1);

    const second = await reprintPost(
      post(`/api/documents/${issId}/reprint`, {}),
      routeContext(issId),
    );
    expect(second.status).toBe(200);
    expect((await second.json()).copyNumber).toBe(2);

    const printed = await printPost(
      post(`/api/documents/${issId}/print`, { format: "80mm" }),
      routeContext(issId),
    );
    expect(printed.status).toBe(200);

    const detail = await documentGet(get(`/api/documents/${issId}`), routeContext(issId));
    const { document } = await detail.json();
    const types = document.events.map((event: { type: string }) => event.type);
    expect(types).toContain("printed");
    expect(types.filter((type: string) => type === "reprinted")).toHaveLength(2);
    expect(document.reprintCount).toBe(2);

    asUser(viewerId, ORG);
    const denied = await reprintPost(
      post(`/api/documents/${issId}/reprint`, {}),
      routeContext(issId),
    );
    expect(denied.status).toBe(403);
  });

  it("generates A4 and 80 mm PDFs from the snapshot with the exact number in the filename", async () => {
    asUser(viewerId, ORG);
    for (const format of ["a4", "80mm"]) {
      const response = await pdfGet(
        get(`/api/documents/${issId}/pdf?format=${format}`),
        routeContext(issId),
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/pdf");
      expect(response.headers.get("content-disposition")).toBe(
        `attachment; filename="${issNumber}.pdf"`,
      );
      const bytes = new Uint8Array(await response.arrayBuffer());
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
      expect(bytes.byteLength).toBeGreaterThan(500);
    }

    const missing = await pdfGet(
      get("/api/documents/does-not-exist/pdf"),
      routeContext("does-not-exist"),
    );
    expect(missing.status).toBe(404);
  });
});

describe("database guards", () => {
  it("blocks edits beyond void/reprint bookkeeping and forbids deletes", async () => {
    await expect(
      sql("UPDATE public.documents SET snapshot_json = '{}' WHERE id = $1", [reissuedGrnId]),
    ).rejects.toThrow(/immutable/i);

    await expect(
      sql("DELETE FROM public.documents WHERE id = $1", [reissuedGrnId]),
    ).rejects.toThrow(/immutable/i);

    // A void document is frozen too; a void reason cannot be rewritten.
    await expect(
      sql("UPDATE public.documents SET void_reason = 'Changed' WHERE id = $1", [grnId]),
    ).rejects.toThrow(/immutable/i);
    await expect(
      sql("UPDATE public.documents SET status = 'issued' WHERE id = $1", [grnId]),
    ).rejects.toThrow(/immutable/i);

    await expect(
      sql("UPDATE public.document_lines SET description = 'Changed' WHERE document_id = $1", [
        reissuedGrnId,
      ]),
    ).rejects.toThrow(/append-only/i);

    await expect(
      sql("UPDATE public.document_events SET actor = 'Nobody' WHERE document_id = $1", [
        reissuedGrnId,
      ]),
    ).rejects.toThrow(/append-only/i);

    // Void status without its bookkeeping fields is rejected.
    await expect(
      sql("UPDATE public.documents SET status = 'void' WHERE id = $1", [reissuedGrnId]),
    ).rejects.toThrow();

    // A reprint counter is allowed bookkeeping.
    await sql("UPDATE public.documents SET reprint_count = reprint_count + 1 WHERE id = $1", [
      reissuedGrnId,
    ]);
    const rows = await sql<{ reprint_count: number }>(
      "SELECT reprint_count FROM public.documents WHERE id = $1",
      [reissuedGrnId],
    );
    expect(rows[0]?.reprint_count).toBeGreaterThan(0);
  });

  it("exposes read-only RLS for the document tables", async () => {
    const tables = [
      "org_document_profiles",
      "document_series",
      "documents",
      "document_lines",
      "document_events",
    ];

    const policies = await sql<{ tablename: string; cmd: string; policyname: string }>(
      `SELECT tablename, cmd, policyname FROM pg_policies
       WHERE schemaname = 'public' AND tablename = ANY($1::text[])`,
      [tables],
    );
    for (const table of tables) {
      const rows = policies.filter((policy) => policy.tablename === table);
      expect(rows.some((policy) => policy.cmd === "SELECT")).toBe(true);
      expect(
        rows.some((policy) => ["ALL", "INSERT", "UPDATE", "DELETE"].includes(policy.cmd)),
      ).toBe(false);
    }

    const grants = await sql<{ table_name: string; privilege_type: string }>(
      `SELECT table_name, privilege_type FROM information_schema.role_table_grants
       WHERE grantee = 'authenticated' AND table_name = ANY($1::text[])`,
      [tables],
    );
    for (const table of tables) {
      const privileges = grants
        .filter((grant) => grant.table_name === table)
        .map((grant) => grant.privilege_type.toUpperCase());
      expect(privileges).toEqual(["SELECT"]);
    }

    const triggers = await sql<{ tgname: string }>(
      `SELECT tgname FROM pg_trigger
       WHERE NOT tgisinternal AND tgname = ANY($1::text[])`,
      [
        [
          "trg_documents_immutable",
          "trg_document_lines_append_only",
          "trg_document_events_append_only",
        ],
      ],
    );
    expect(triggers).toHaveLength(3);

    const index = await sql<{ indexdef: string }>(
      "SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'ux_documents_series_number'",
    );
    expect(index[0]?.indexdef).toMatch(/UNIQUE/i);
    expect(index[0]?.indexdef).toMatch(/WHERE/i);
  });

  it("allocates distinct numbers for concurrent issuance", async () => {
    const product = await createProduct(ORG, {
      sku: "DOC-CONCURRENT",
      name: "Concurrent Pechay",
      category: "Leafy",
      unit: "kg",
    });
    const first = await createMovement(ORG, {
      type: "receive",
      productId: product.id,
      lot: { lotCode: "DOC-CONCURRENT-1" },
      quantityMilli: 1000,
      unitCostCentavos: 1000,
      idempotencyKey: "doc-test-concurrent-1",
      createdBy: "Doc Staff",
    });
    const second = await createMovement(ORG, {
      type: "receive",
      productId: product.id,
      lot: { lotCode: "DOC-CONCURRENT-2" },
      quantityMilli: 1000,
      unitCostCentavos: 1000,
      idempotencyKey: "doc-test-concurrent-2",
      createdBy: "Doc Staff",
    });

    const results = await Promise.all([
      issueDocument(ORG, { movementId: first.movement.id, createdBy: "Doc Staff" }),
      issueDocument(ORG, { movementId: second.movement.id, createdBy: "Doc Staff" }),
    ]);
    expect(results.every((result) => result.duplicate === false)).toBe(true);
    const numbers = results.map((result) => result.document.number);
    expect(new Set(numbers).size).toBe(2);
    for (const number of numbers) {
      expect(number).toMatch(/^GRN-\d{4}-\d{6}$/);
    }
  });
});
