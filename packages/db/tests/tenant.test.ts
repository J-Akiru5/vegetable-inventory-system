import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeTestDb, insertAuthUser, resetDb } from "./helpers/test-db";

const {
  addMember,
  closeDatabase,
  createMember,
  createMovement,
  createOrganization,
  createProduct,
  createProfile,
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
  revokeMember,
  saveAiProviderConfig,
  setPlatformAdmin,
  updateMemberRole,
  writeAudit,
} = await import("../src/index");

const ORG = DEFAULT_ORG_ID;

async function makeProfile(username: string, name: string) {
  const auth = await insertAuthUser();
  return createProfile({ id: auth.id, username, name, email: auth.email });
}

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await closeDatabase();
  await closeTestDb();
});

describe("tenancy", () => {
  it("keeps products and movements inside their organization", async () => {
    const second = await createOrganization({ name: "Second Stall", slug: "second-stall" });
    const productA = await createProduct(ORG, {
      sku: "SHARED-SKU",
      name: "A",
      category: "Test",
      unit: "kg",
    });
    const productB = await createProduct(second.id, {
      sku: "SHARED-SKU",
      name: "B",
      category: "Test",
      unit: "kg",
    });
    expect(productA.id).not.toBe(productB.id);
    expect((await listProducts(ORG, { status: "all" })).map((product) => product.id)).toEqual([
      productA.id,
    ]);
    expect((await listProducts(second.id, { status: "all" })).map((product) => product.id)).toEqual([
      productB.id,
    ]);

    await createMovement(ORG, {
      type: "receive",
      productId: productA.id,
      lot: { lotCode: "LOT-A" },
      quantityMilli: 5000,
      unitCostCentavos: 1000,
      idempotencyKey: "shared-key",
    });
    await createMovement(second.id, {
      type: "receive",
      productId: productB.id,
      lot: { lotCode: "LOT-B" },
      quantityMilli: 7000,
      unitCostCentavos: 2000,
      idempotencyKey: "shared-key",
    });

    expect((await listMovements(ORG)).map((movement) => movement.productId)).toEqual([
      productA.id,
    ]);
    expect((await listMovements(second.id)).map((movement) => movement.productId)).toEqual([
      productB.id,
    ]);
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

  it("returns a tenant context only for an active membership and organization", async () => {
    const viewer = await makeProfile("tenant-viewer", "Viewer");
    await addMember(ORG, viewer.id, "viewer");
    const context = await getSessionContext(viewer.id, ORG);
    expect(context?.org?.id).toBe(ORG);
    expect(context?.permissions).toContain("view_inventory");
    expect(context?.permissions).not.toContain("manage_catalog");

    const second = await createOrganization({ name: "Suspended Stall", slug: "suspended-stall" });
    await addMember(second.id, viewer.id, "viewer");
    expect((await getSessionContext(viewer.id, second.id))?.org?.id).toBe(second.id);

    await revokeMember(second.id, viewer.id);
    const revoked = await getSessionContext(viewer.id, second.id);
    expect(revoked?.org).toBeNull();
    expect(revoked?.permissions).toEqual([]);
  });

  it("attaches an existing auth profile to another organization", async () => {
    const second = await createOrganization({ name: "Invite Target", slug: "invite-target" });
    const existing = await makeProfile("cross-tenant", "Existing");
    await addMember(ORG, existing.id, "staff");

    const attached = await createMember(second.id, {
      userId: existing.id,
      role: "owner",
    });
    expect(attached.userId).toBe(existing.id);
    expect((await listMembers(second.id)).map((member) => member.userId)).toEqual([existing.id]);

    await revokeMember(ORG, existing.id);
    const restored = await createMember(ORG, { userId: existing.id, role: "staff" });
    expect(restored.userId).toBe(existing.id);
  });

  it("creates a profile for a new auth user when username and name are supplied", async () => {
    const auth = await insertAuthUser("new-member@example.test");
    const member = await createMember(ORG, {
      userId: auth.id,
      username: "new-member",
      name: "New Member",
      email: auth.email,
      role: "manager",
    });
    expect(member.userId).toBe(auth.id);
    expect((await listMembers(ORG)).map((row) => row.role)).toEqual(["manager"]);
  });

  it("protects the last owner and lists members", async () => {
    const owner = await makeProfile("owner-test-owner", "Owner");
    const second = await createOrganization({ name: "Owner Test", slug: "owner-test" });
    await addMember(second.id, owner.id, "owner");
    const manager = await createMember(second.id, {
      userId: (await makeProfile("owner-test-manager", "Manager")).id,
      role: "manager",
    });
    await expect(updateMemberRole(second.id, owner.id, "admin")).rejects.toThrow(
      /at least one owner/i,
    );
    await updateMemberRole(second.id, manager.userId, "owner");
    await expect(revokeMember(second.id, manager.userId)).resolves.toBeUndefined();
    expect(await listMembers(second.id)).toHaveLength(1);
    expect((await listOrganizations()).map((org) => org.id)).toContain(second.id);
  });
});

describe("platform authority", () => {
  it("grants and revokes platform admin separately from tenant roles", async () => {
    const user = await makeProfile("platform-steward", "Steward");
    expect(await isPlatformAdmin(user.id)).toBe(false);
    await setPlatformAdmin(user.id, true);
    expect(await isPlatformAdmin(user.id)).toBe(true);
    await setPlatformAdmin(user.id, false);
    expect(await isPlatformAdmin(user.id)).toBe(false);
  });

  it("scopes audit entries to an organization", async () => {
    const second = await createOrganization({ name: "Audit Stall", slug: "audit-stall" });
    await writeAudit({
      orgId: ORG,
      actor: "Owner",
      action: "test.one",
      entity: "test",
    });
    await writeAudit({
      orgId: second.id,
      actor: "Owner",
      action: "test.two",
      entity: "test",
    });
    expect((await listAudit(ORG)).map((entry) => entry.action)).toEqual(["test.one"]);
    expect((await listAudit(second.id)).map((entry) => entry.action)).toEqual(["test.two"]);
    expect(
      (await listAudit(null))
        .map((entry) => entry.action)
        .sort(),
    ).toEqual(["test.one", "test.two"]);
  });
});

describe("audit and user pagination", () => {
  it("pages audit entries with a stable order and an empty page beyond the end", async () => {
    const second = await createOrganization({ name: "Audit Page Stall", slug: "audit-page-stall" });
    for (let index = 0; index < 5; index += 1) {
      await writeAudit({
        orgId: ORG,
        actor: "Owner",
        action: `page.${index}`,
        entity: "test",
      });
    }
    await writeAudit({
      orgId: second.id,
      actor: "Owner",
      action: "page.other",
      entity: "test",
    });

    const expected = (await listAudit(ORG, 10)).map((entry) => entry.id);
    const first = await listAuditPage(ORG, { page: 1, pageSize: 2 });
    const secondPage = await listAuditPage(ORG, { page: 2, pageSize: 2 });
    const third = await listAuditPage(ORG, { page: 3, pageSize: 2 });
    expect(first.total).toBe(5);
    expect([...first.items, ...secondPage.items, ...third.items].map((entry) => entry.id)).toEqual(
      expected,
    );
    expect(third.items).toHaveLength(1);
    expect(secondPage.total).toBe(5);

    const beyond = await listAuditPage(ORG, { page: 9, pageSize: 2 });
    expect(beyond.items).toEqual([]);
    expect(beyond.total).toBe(5);
    expect((await listAuditPage(second.id, { page: 1, pageSize: 2 })).total).toBe(1);
  });

  it("pages platform users by name with a stable tiebreaker", async () => {
    await makeProfile("page-user-a", "Alpha");
    await makeProfile("page-user-b", "Bravo");
    await makeProfile("page-user-c", "Charlie");

    const first = await listUsersPage({ page: 1, pageSize: 2 });
    const second = await listUsersPage({ page: 2, pageSize: 2 });
    expect(first.total).toBe(3);
    expect(first.items).toHaveLength(2);
    expect(second.items).toHaveLength(1);
    expect(first.items[0]?.id).not.toBe(second.items[0]?.id);

    const beyond = await listUsersPage({ page: 99, pageSize: 2 });
    expect(beyond.items).toEqual([]);
    expect(beyond.total).toBe(3);
  });
});

describe("AI provider storage", () => {
  it("stores key material for the runtime but never exposes it in the public config", async () => {
    const created = await saveAiProviderConfig(ORG, {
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
    expect("apiKeyCiphertext" in created).toBe(false);

    const publicRows = await listAiProviderConfigs(ORG);
    expect(publicRows).toHaveLength(1);
    expect("apiKeyCiphertext" in publicRows[0]).toBe(false);

    const runtimeRows = await listAiRuntimeConfigs(ORG);
    expect(runtimeRows).toHaveLength(1);
    expect(runtimeRows[0]?.apiKeyCiphertext).toBe("aa");
    expect(runtimeRows[0]?.apiKeyVersion).toBe(1);

    const platformRows = await listAiProviderConfigs(null);
    expect(platformRows).toEqual([]);
  });
});
