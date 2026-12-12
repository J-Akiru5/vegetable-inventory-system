import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const tempDir = mkdtempSync(join(tmpdir(), "vis-db-tenant-"));
process.env.DATABASE_PATH = join(tempDir, "tenant.db");
process.env.APP_SECRET = "tenant-test-secret";

const {
  addMember,
  closeDatabase,
  createMember,
  createMovement,
  createOrganization,
  createProduct,
  createUser,
  DEFAULT_ADMIN_USER_ID,
  DEFAULT_ORG_ID,
  effectivePermissions,
  getSessionContext,
  isPlatformAdmin,
  listAiProviderConfigs,
  listAiRuntimeConfigs,
  listAudit,
  listAuditPage,
  listMembers,
  listMovements,
  listOrganizations,
  listProducts,
  listUsersPage,
  resetDatabase,
  revokeMember,
  saveAiProviderConfig,
  setPlatformAdmin,
  updateMemberRole,
  writeAudit,
} = await import("../src/index");

const ORG = DEFAULT_ORG_ID;

beforeEach(() => {
  resetDatabase();
});

afterAll(() => {
  closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

describe("tenancy", () => {
  it("keeps products and movements inside their organization", () => {
    const second = createOrganization({ name: "Second Stall", slug: "second-stall" });
    const productA = createProduct(ORG, {
      sku: "SHARED-SKU",
      name: "A",
      category: "Test",
      unit: "kg",
    });
    const productB = createProduct(second.id, {
      sku: "SHARED-SKU",
      name: "B",
      category: "Test",
      unit: "kg",
    });
    expect(productA.id).not.toBe(productB.id);
    expect(listProducts(ORG, { status: "all" }).map((product) => product.id)).toEqual([
      productA.id,
    ]);
    expect(listProducts(second.id, { status: "all" }).map((product) => product.id)).toEqual([
      productB.id,
    ]);

    createMovement(ORG, {
      type: "receive",
      productId: productA.id,
      lot: { lotCode: "LOT-A" },
      quantityMilli: 5000,
      unitCostCentavos: 1000,
      idempotencyKey: "shared-key",
    });
    createMovement(second.id, {
      type: "receive",
      productId: productB.id,
      lot: { lotCode: "LOT-B" },
      quantityMilli: 7000,
      unitCostCentavos: 2000,
      idempotencyKey: "shared-key",
    });

    expect(listMovements(ORG).map((movement) => movement.productId)).toEqual([productA.id]);
    expect(listMovements(second.id).map((movement) => movement.productId)).toEqual([productB.id]);
  });

  it("resolves role defaults and overrides fail-closed", () => {
    expect(effectivePermissions("viewer").has("manage_catalog")).toBe(false);
    expect(effectivePermissions("owner").has("manage_members")).toBe(true);
    expect(
      effectivePermissions("viewer", [{ permission: "manage_catalog", revokedAt: null }]).has(
        "manage_catalog",
      ),
    ).toBe(true);
    expect(
      effectivePermissions("owner", [
        { permission: "manage_members", revokedAt: new Date().toISOString() },
      ]).has("manage_members"),
    ).toBe(false);
    expect(
      effectivePermissions("viewer", [{ permission: "not_a_permission", revokedAt: null }]).size,
    ).toBe(effectivePermissions("viewer").size);
  });

  it("returns a tenant context only for an active membership and organization", () => {
    const viewer = createUser({ username: "tenant-viewer", name: "Viewer", pin: "8642" });
    addMember(ORG, viewer.id, "viewer");
    const context = getSessionContext(viewer.id, ORG);
    expect(context?.org?.id).toBe(ORG);
    expect(context?.permissions).toContain("view_inventory");
    expect(context?.permissions).not.toContain("manage_catalog");

    const second = createOrganization({ name: "Suspended Stall", slug: "suspended-stall" });
    addMember(second.id, viewer.id, "viewer");
    expect(getSessionContext(viewer.id, second.id)?.org?.id).toBe(second.id);

    revokeMember(second.id, viewer.id);
    const revoked = getSessionContext(viewer.id, second.id);
    expect(revoked?.org).toBeNull();
    expect(revoked?.permissions).toEqual([]);
  });

  it("does not attach a global account to a different organization by username", () => {
    const second = createOrganization({ name: "Invite Target", slug: "invite-target" });
    const existing = createUser({ username: "cross-tenant", name: "Existing", pin: "4321" });
    addMember(ORG, existing.id, "staff");
    expect(() =>
      createMember(second.id, {
        username: "cross-tenant",
        name: "Hijack",
        pin: "9999",
        role: "owner",
      }),
    ).toThrow(/already belongs to another account/i);

    // Restoring a revoked member of the same organization is allowed and rotates the PIN.
    revokeMember(ORG, existing.id);
    const restored = createMember(ORG, {
      username: "cross-tenant",
      name: "Restored",
      pin: "6789",
      role: "staff",
    });
    expect(restored.userId).toBe(existing.id);
  });

  it("protects the last owner and lists members", () => {
    const second = createOrganization({ name: "Owner Test", slug: "owner-test" });
    addMember(second.id, DEFAULT_ADMIN_USER_ID, "owner");
    const manager = createMember(second.id, {
      username: "owner-test-manager",
      name: "Manager",
      pin: "7531",
      role: "manager",
    });
    expect(() => updateMemberRole(second.id, DEFAULT_ADMIN_USER_ID, "admin")).toThrow(
      /at least one owner/i,
    );
    updateMemberRole(second.id, manager.userId, "owner");
    expect(() => revokeMember(second.id, manager.userId)).not.toThrow();
    expect(listMembers(second.id)).toHaveLength(1);
    expect(listOrganizations().map((org) => org.id)).toContain(second.id);
  });
});

describe("platform authority", () => {
  it("grants and revokes platform admin separately from tenant roles", () => {
    expect(isPlatformAdmin(DEFAULT_ADMIN_USER_ID)).toBe(false);
    setPlatformAdmin(DEFAULT_ADMIN_USER_ID, true);
    expect(isPlatformAdmin(DEFAULT_ADMIN_USER_ID)).toBe(true);
    setPlatformAdmin(DEFAULT_ADMIN_USER_ID, false);
    expect(isPlatformAdmin(DEFAULT_ADMIN_USER_ID)).toBe(false);
  });

  it("scopes audit entries to an organization", () => {
    const second = createOrganization({ name: "Audit Stall", slug: "audit-stall" });
    writeAudit({
      orgId: ORG,
      actor: "Owner",
      action: "test.one",
      entity: "test",
    });
    writeAudit({
      orgId: second.id,
      actor: "Owner",
      action: "test.two",
      entity: "test",
    });
    expect(listAudit(ORG).map((entry) => entry.action)).toEqual(["test.one"]);
    expect(listAudit(second.id).map((entry) => entry.action)).toEqual(["test.two"]);
    expect(
      listAudit(null)
        .map((entry) => entry.action)
        .sort(),
    ).toEqual(["test.one", "test.two"]);
  });
});

describe("audit and user pagination", () => {
  it("pages audit entries with a stable order and an empty page beyond the end", () => {
    const second = createOrganization({ name: "Audit Page Stall", slug: "audit-page-stall" });
    for (let index = 0; index < 5; index += 1) {
      writeAudit({
        orgId: ORG,
        actor: "Owner",
        action: `page.${index}`,
        entity: "test",
      });
    }
    writeAudit({
      orgId: second.id,
      actor: "Owner",
      action: "page.other",
      entity: "test",
    });

    const expected = listAudit(ORG, 10).map((entry) => entry.id);
    const first = listAuditPage(ORG, { page: 1, pageSize: 2 });
    const secondPage = listAuditPage(ORG, { page: 2, pageSize: 2 });
    const third = listAuditPage(ORG, { page: 3, pageSize: 2 });
    expect(first.total).toBe(5);
    expect([...first.items, ...secondPage.items, ...third.items].map((entry) => entry.id)).toEqual(
      expected,
    );
    expect(third.items).toHaveLength(1);
    expect(secondPage.total).toBe(5);

    const beyond = listAuditPage(ORG, { page: 9, pageSize: 2 });
    expect(beyond.items).toEqual([]);
    expect(beyond.total).toBe(5);
    expect(listAuditPage(second.id, { page: 1, pageSize: 2 }).total).toBe(1);
  });

  it("pages platform users by name with a stable tiebreaker", () => {
    const first = listUsersPage({ page: 1, pageSize: 1 });
    const second = listUsersPage({ page: 2, pageSize: 1 });
    expect(first.total).toBeGreaterThanOrEqual(2);
    expect(first.items).toHaveLength(1);
    expect(second.items).toHaveLength(1);
    expect(first.items[0]?.id).not.toBe(second.items[0]?.id);

    const beyond = listUsersPage({ page: 99, pageSize: 1 });
    expect(beyond.items).toEqual([]);
    expect(beyond.total).toBe(first.total);
  });
});

describe("AI provider storage", () => {
  it("stores key material for the runtime but never exposes it in the public config", () => {
    const created = saveAiProviderConfig(ORG, {
      provider: "openai",
      label: "Tenant OpenAI",
      model: "gpt-4o-mini",
      key: {
        ciphertext: "aa",
        iv: "bb",
        tag: "cc",
        version: 1,
        last4: "1234",
      },
    });
    expect(created.hasKey).toBe(true);
    expect(created.keyLast4).toBe("1234");
    expect((created as unknown as { apiKeyCiphertext?: string }).apiKeyCiphertext).toBeUndefined();

    const publicRows = listAiProviderConfigs(ORG);
    expect(publicRows).toHaveLength(1);
    expect(publicRows[0].hasKey).toBe(true);
    expect((publicRows[0] as unknown as { apiKeyCiphertext?: string }).apiKeyCiphertext).toBe(
      undefined,
    );

    const runtimeRows = listAiRuntimeConfigs(ORG);
    expect(runtimeRows).toHaveLength(1);
    expect(runtimeRows[0].apiKeyCiphertext).toBe("aa");
    expect(runtimeRows[0].apiKeyIv).toBe("bb");
    expect(runtimeRows[0].apiKeyTag).toBe("cc");
  });
});
