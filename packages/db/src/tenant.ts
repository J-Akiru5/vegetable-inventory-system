import { randomUUID } from "node:crypto";
import {
  bool,
  getDb,
  hashPin,
  int,
  nowIso,
  text,
  transaction,
  trimmed,
  verifyPinHash,
} from "./core";
import { normalizePageRequest, type PageRequest, type PageResult } from "./pagination";
import { AppError } from "./types";

/**
 * Tenancy, identity and RBAC. Roles are tenant-scoped; platform authority is a
 * separate grant so an organization owner can never promote themselves into
 * the super-admin console.
 */

export const PERMISSIONS = [
  "view_dashboard",
  "view_inventory",
  "view_movements",
  "view_reports",
  "record_movements",
  "manage_catalog",
  "manage_suppliers",
  "manage_settings",
  "manage_members",
  "manage_ai",
  "use_ai",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const PERMISSION_SET = new Set<string>(PERMISSIONS);

export function isPermission(value: string): value is Permission {
  return PERMISSION_SET.has(value);
}

export type MemberRole = "owner" | "admin" | "manager" | "staff" | "viewer";

export const MEMBER_ROLES: MemberRole[] = ["owner", "admin", "manager", "staff", "viewer"];

export const ROLE_DEFAULTS: Record<MemberRole, readonly Permission[]> = {
  owner: PERMISSIONS,
  admin: PERMISSIONS,
  manager: [
    "view_dashboard",
    "view_inventory",
    "view_movements",
    "view_reports",
    "record_movements",
    "manage_catalog",
    "manage_suppliers",
    "use_ai",
  ],
  staff: ["view_dashboard", "view_inventory", "view_movements", "record_movements", "use_ai"],
  viewer: ["view_dashboard", "view_inventory", "view_movements", "view_reports", "use_ai"],
};

export interface PermissionOverride {
  permission: string;
  revokedAt: string | null;
}

export function effectivePermissions(
  role: MemberRole,
  overrides: readonly PermissionOverride[] = [],
): Set<Permission> {
  const defaults = ROLE_DEFAULTS[role] ?? [];
  const effective = new Set<Permission>(defaults);
  for (const override of overrides) {
    if (!isPermission(override.permission)) continue;
    if (override.revokedAt) effective.delete(override.permission);
    else effective.add(override.permission);
  }
  return effective;
}

export interface PlatformUser {
  id: string;
  username: string;
  email: string | null;
  name: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended" | "archived";
  plan: "stall" | "market" | "network";
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationSummary extends Organization {
  memberCount: number;
  productCount: number;
  movementCount: number;
  lastActivityAt: string | null;
}

export interface MembershipSummary {
  id: string;
  orgId: string;
  orgName: string;
  orgSlug: string;
  orgStatus: Organization["status"];
  role: MemberRole;
  createdAt: string;
  revokedAt: string | null;
}

export interface MemberSummary {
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

export interface SessionContext {
  user: PlatformUser;
  sessionVersion: number;
  org: Organization | null;
  membership: MembershipSummary | null;
  permissions: Permission[];
  platformAdmin: boolean;
}

interface UserRow {
  id: string;
  username: string;
  email: string | null;
  name: string;
  is_active: number;
  session_version: number;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

interface MembershipRow {
  id: string;
  org_id: string;
  user_id: string;
  role: MemberRole;
  created_at: string;
  revoked_at: string | null;
}

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  status: Organization["status"];
  plan: Organization["plan"];
  created_at: string;
  updated_at: string;
}

function mapUser(row: UserRow): PlatformUser {
  return {
    id: row.id,
    username: row.username,
    email: text(row.email),
    name: row.name,
    isActive: bool(row.is_active),
    lastLoginAt: text(row.last_login_at),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapOrg(row: OrgRow): Organization {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    plan: row.plan,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

function validateUsername(value: string): string {
  const username = normalizeUsername(value);
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
    throw new AppError(
      "invalid_input",
      "Username must be 3–32 characters: lowercase letters, digits, dot, dash or underscore",
    );
  }
  return username;
}

function validatePin(pin: string): string {
  if (!/^\d{4,8}$/.test(pin)) {
    throw new AppError("invalid_input", "PIN must be 4–8 digits");
  }
  return pin;
}

function validateRole(role: string): MemberRole {
  if (!MEMBER_ROLES.includes(role as MemberRole)) {
    throw new AppError("invalid_input", "Unknown role");
  }
  return role as MemberRole;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function getOrgRow(orgId: string): OrgRow | undefined {
  return getDb().prepare("SELECT * FROM organizations WHERE id = ?").get(orgId) as
    | OrgRow
    | undefined;
}

export function getOrganization(orgId: string): Organization {
  const row = getOrgRow(orgId);
  if (!row) throw new AppError("not_found", "Organization not found", 404);
  return mapOrg(row);
}

export function getUserById(userId: string): PlatformUser | undefined {
  const row = getDb().prepare("SELECT * FROM users WHERE id = ?").get(userId) as
    | UserRow
    | undefined;
  return row ? mapUser(row) : undefined;
}

export function createUser(input: {
  username: string;
  name: string;
  pin: string;
  email?: string;
  isActive?: boolean;
}): PlatformUser {
  const username = validateUsername(input.username);
  const name = trimmed(input.name);
  if (!name) throw new AppError("invalid_input", "Name is required");
  const pin = validatePin(input.pin);
  const email = trimmed(input.email) || null;
  const id = randomUUID();
  const at = nowIso();
  const hashed = hashPin(pin);
  try {
    getDb()
      .prepare(
        `INSERT INTO users (id, username, email, name, pin_salt, pin_hash, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        username,
        email,
        name,
        hashed.salt,
        hashed.hash,
        input.isActive === false ? 0 : 1,
        at,
        at,
      );
  } catch (error) {
    if (String(error).includes("users.username")) {
      throw new AppError("conflict", "Username already exists", 409);
    }
    if (String(error).includes("users.email")) {
      throw new AppError("conflict", "Email already exists", 409);
    }
    throw error;
  }
  return getUserById(id) as PlatformUser;
}

export function updateUser(
  userId: string,
  patch: { name?: string; email?: string | null; pin?: string; isActive?: boolean },
): PlatformUser {
  const current = getUserById(userId);
  if (!current) throw new AppError("not_found", "User not found", 404);
  const fields: string[] = [];
  const values: Array<string | number | null> = [];
  if (patch.name !== undefined) {
    const name = trimmed(patch.name);
    if (!name) throw new AppError("invalid_input", "Name is required");
    fields.push("name = ?");
    values.push(name);
  }
  if (patch.email !== undefined) {
    fields.push("email = ?");
    values.push(trimmed(patch.email) || null);
  }
  if (patch.pin !== undefined) {
    const hashed = hashPin(validatePin(patch.pin));
    fields.push("pin_salt = ?", "pin_hash = ?", "session_version = session_version + 1");
    values.push(hashed.salt, hashed.hash);
  }
  if (patch.isActive !== undefined) {
    fields.push("is_active = ?");
    values.push(patch.isActive ? 1 : 0);
  }
  if (fields.length > 0) {
    fields.push("updated_at = ?");
    values.push(nowIso(), userId);
    try {
      getDb()
        .prepare(`UPDATE users SET ${fields.join(", ")} WHERE id = ?`)
        .run(...values);
    } catch (error) {
      if (String(error).includes("users.email")) {
        throw new AppError("conflict", "Email already exists", 409);
      }
      throw error;
    }
  }
  return getUserById(userId) as PlatformUser;
}

function userRowByLogin(login: string): UserRow | undefined {
  return getDb()
    .prepare("SELECT * FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)")
    .get(login.trim(), login.trim()) as UserRow | undefined;
}

export function authenticateUser(
  login: string,
  pin: string,
): { user: PlatformUser } | { error: "unknown" | "pin" | "inactive" } {
  const row = userRowByLogin(login);
  if (!row) return { error: "unknown" };
  const pinRow = getDb()
    .prepare("SELECT pin_salt, pin_hash FROM users WHERE id = ?")
    .get(row.id) as { pin_salt: string; pin_hash: string };
  if (!verifyPinHash(pin, pinRow.pin_salt, pinRow.pin_hash)) return { error: "pin" };
  if (!bool(row.is_active)) return { error: "inactive" };
  getDb()
    .prepare("UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?")
    .run(nowIso(), nowIso(), row.id);
  return { user: { ...mapUser(row), isActive: true, lastLoginAt: nowIso() } };
}

export function verifyUserPin(userId: string, pin: string): boolean {
  const row = getDb()
    .prepare("SELECT pin_salt, pin_hash FROM users WHERE id = ? AND is_active = 1")
    .get(userId) as { pin_salt: string; pin_hash: string } | undefined;
  if (!row) return false;
  return verifyPinHash(pin, row.pin_salt, row.pin_hash);
}

export function recordLogin(userId: string): void {
  getDb()
    .prepare("UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?")
    .run(nowIso(), nowIso(), userId);
}

/** PIN-only login for the compact stall form. Returns every active match. */
export function authenticateByPin(pin: string): PlatformUser[] {
  const rows = getDb()
    .prepare("SELECT * FROM users WHERE is_active = 1")
    .all() as unknown as UserRow[];
  const matches: PlatformUser[] = [];
  for (const row of rows) {
    const pinRow = getDb()
      .prepare("SELECT pin_salt, pin_hash FROM users WHERE id = ?")
      .get(row.id) as { pin_salt: string; pin_hash: string };
    if (verifyPinHash(pin, pinRow.pin_salt, pinRow.pin_hash)) matches.push(mapUser(row));
  }
  return matches;
}

export type PlatformUserSummary = PlatformUser & {
  memberships: MembershipSummary[];
  platformAdmin: boolean;
};

function withPlatformDetails(row: UserRow): PlatformUserSummary {
  const user = mapUser(row);
  return {
    ...user,
    memberships: listUserMemberships(user.id),
    platformAdmin: isPlatformAdmin(user.id),
  };
}

export function listUsers(): PlatformUserSummary[] {
  const rows = getDb()
    .prepare("SELECT * FROM users ORDER BY name COLLATE NOCASE, username COLLATE NOCASE, id")
    .all() as unknown as UserRow[];
  return rows.map(withPlatformDetails);
}

export function listUsersPage(pageRequest: PageRequest = {}): PageResult<PlatformUserSummary> {
  const { page, pageSize, limit, offset } = normalizePageRequest(pageRequest);
  const totalRow = getDb().prepare("SELECT COUNT(*) AS total FROM users").get() as {
    total: number;
  };
  const rows = getDb()
    .prepare(
      `SELECT * FROM users
       ORDER BY name COLLATE NOCASE, username COLLATE NOCASE, id
       LIMIT ? OFFSET ?`,
    )
    .all(limit, offset) as unknown as UserRow[];
  return {
    items: rows.map(withPlatformDetails),
    total: int(totalRow.total),
    page,
    pageSize,
  };
}

export function isPlatformAdmin(userId: string): boolean {
  const row = getDb()
    .prepare("SELECT revoked_at, expires_at FROM platform_admins WHERE user_id = ?")
    .get(userId) as { revoked_at: string | null; expires_at: string | null } | undefined;
  if (!row || row.revoked_at) return false;
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) return false;
  return true;
}

export function setPlatformAdmin(userId: string, enabled: boolean): void {
  const user = getUserById(userId);
  if (!user) throw new AppError("not_found", "User not found", 404);
  const existing = getDb()
    .prepare("SELECT id FROM platform_admins WHERE user_id = ?")
    .get(userId) as { id: string } | undefined;
  if (enabled) {
    if (existing) {
      getDb()
        .prepare(
          "UPDATE platform_admins SET revoked_at = NULL, expires_at = NULL WHERE user_id = ?",
        )
        .run(userId);
    } else {
      getDb()
        .prepare("INSERT INTO platform_admins (id, user_id, created_at) VALUES (?, ?, ?)")
        .run(randomUUID(), userId, nowIso());
    }
  } else if (existing) {
    getDb()
      .prepare("UPDATE platform_admins SET revoked_at = ? WHERE user_id = ?")
      .run(nowIso(), userId);
  }
}

export function createOrganization(input: {
  name: string;
  slug?: string;
  plan?: Organization["plan"];
  status?: Organization["status"];
}): Organization {
  const name = trimmed(input.name);
  if (!name) throw new AppError("invalid_input", "Organization name is required");
  const slug = slugify(input.slug || name);
  if (!slug) throw new AppError("invalid_input", "Organization slug is required");
  const plan = input.plan ?? "stall";
  const status = input.status ?? "active";
  if (!["stall", "market", "network"].includes(plan)) {
    throw new AppError("invalid_input", "Unknown plan");
  }
  if (!["active", "suspended", "archived"].includes(status)) {
    throw new AppError("invalid_input", "Unknown status");
  }
  const id = randomUUID();
  const at = nowIso();
  try {
    transaction(() => {
      getDb()
        .prepare(
          `INSERT INTO organizations (id, name, slug, status, plan, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, name, slug, status, plan, at, at);
      const settings = getDb().prepare(
        "INSERT OR IGNORE INTO settings (org_id, key, value) VALUES (?, ?, ?)",
      );
      settings.run(id, "storeName", name);
      settings.run(id, "currency", "PHP");
      settings.run(id, "lowStockDefaultMilli", "2000");
      settings.run(id, "expiryWarningDays", "3");
    });
  } catch (error) {
    if (String(error).includes("organizations.slug")) {
      throw new AppError("conflict", "That organization slug is already taken", 409);
    }
    throw error;
  }
  return getOrganization(id);
}

export function updateOrganization(
  orgId: string,
  patch: {
    name?: string;
    slug?: string;
    status?: Organization["status"];
    plan?: Organization["plan"];
  },
): Organization {
  getOrganization(orgId);
  const fields: string[] = [];
  const values: Array<string> = [];
  if (patch.name !== undefined) {
    const name = trimmed(patch.name);
    if (!name) throw new AppError("invalid_input", "Name is required");
    fields.push("name = ?");
    values.push(name);
  }
  if (patch.slug !== undefined) {
    const slug = slugify(patch.slug);
    if (!slug) throw new AppError("invalid_input", "Slug is required");
    fields.push("slug = ?");
    values.push(slug);
  }
  if (patch.status !== undefined) {
    if (!["active", "suspended", "archived"].includes(patch.status)) {
      throw new AppError("invalid_input", "Unknown status");
    }
    fields.push("status = ?");
    values.push(patch.status);
  }
  if (patch.plan !== undefined) {
    if (!["stall", "market", "network"].includes(patch.plan)) {
      throw new AppError("invalid_input", "Unknown plan");
    }
    fields.push("plan = ?");
    values.push(patch.plan);
  }
  if (fields.length > 0) {
    fields.push("updated_at = ?");
    values.push(nowIso(), orgId);
    try {
      getDb()
        .prepare(`UPDATE organizations SET ${fields.join(", ")} WHERE id = ?`)
        .run(...values);
    } catch (error) {
      if (String(error).includes("organizations.slug")) {
        throw new AppError("conflict", "That organization slug is already taken", 409);
      }
      throw error;
    }
  }
  return getOrganization(orgId);
}

export function listOrganizations(includeArchived = true): OrganizationSummary[] {
  const rows = getDb()
    .prepare(
      `SELECT o.*,
         (SELECT COUNT(*) FROM memberships m WHERE m.org_id = o.id AND m.revoked_at IS NULL) AS member_count,
         (SELECT COUNT(*) FROM products p WHERE p.org_id = o.id AND p.is_active = 1) AS product_count,
         (SELECT COUNT(*) FROM movements mv WHERE mv.org_id = o.id) AS movement_count,
         (SELECT MAX(created_at) FROM movements mv WHERE mv.org_id = o.id) AS last_activity_at
       FROM organizations o
       ${includeArchived ? "" : "WHERE o.status <> 'archived'"}
       ORDER BY o.created_at`,
    )
    .all() as unknown as Array<
    OrgRow & {
      member_count: number;
      product_count: number;
      movement_count: number;
      last_activity_at: string | null;
    }
  >;
  return rows.map((row) => ({
    ...mapOrg(row),
    memberCount: int(row.member_count),
    productCount: int(row.product_count),
    movementCount: int(row.movement_count),
    lastActivityAt: text(row.last_activity_at),
  }));
}

export function addMember(orgId: string, userId: string, role: MemberRole): MemberSummary {
  getOrganization(orgId);
  const user = getUserById(userId);
  if (!user) throw new AppError("not_found", "User not found", 404);
  const existing = getDb()
    .prepare("SELECT * FROM memberships WHERE org_id = ? AND user_id = ?")
    .get(orgId, userId) as MembershipRow | undefined;
  if (existing) {
    getDb()
      .prepare("UPDATE memberships SET role = ?, revoked_at = NULL WHERE id = ?")
      .run(validateRole(role), existing.id);
  } else {
    getDb()
      .prepare(
        "INSERT INTO memberships (id, org_id, user_id, role, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(randomUUID(), orgId, userId, validateRole(role), nowIso());
  }
  return getMember(orgId, userId) as MemberSummary;
}

export function createMember(
  orgId: string,
  input: { username: string; name: string; pin: string; email?: string; role: MemberRole },
): MemberSummary {
  const existing = userRowByLogin(input.username);
  if (!existing) {
    const user = createUser({
      username: input.username,
      name: input.name,
      pin: input.pin,
      email: input.email,
    });
    return addMember(orgId, user.id, input.role);
  }

  // Never attach a global account to a new tenant just because a username or
  // email matches. That would let one tenant's administrator capture an
  // existing account (including one used by another organization). A revoked
  // member of THIS organization can be restored here, and the supplied PIN
  // rotates their credentials.
  const membership = getDb()
    .prepare("SELECT id FROM memberships WHERE org_id = ? AND user_id = ?")
    .get(orgId, existing.id) as { id: string } | undefined;
  if (!membership) {
    throw new AppError(
      "conflict",
      "That username or email already belongs to another account. Choose another, or ask a platform administrator to attach it.",
      409,
    );
  }
  updateUser(existing.id, {
    name: input.name,
    email: input.email,
    pin: input.pin,
  });
  return addMember(orgId, existing.id, input.role);
}

export function getMember(orgId: string, userId: string): MemberSummary | undefined {
  const row = getDb()
    .prepare(
      `SELECT m.id AS membership_id, m.role, m.created_at, u.*
       FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.org_id = ? AND m.user_id = ? AND m.revoked_at IS NULL`,
    )
    .get(orgId, userId) as
    | (UserRow & { membership_id: string; role: MemberRole; created_at: string })
    | undefined;
  if (!row) return undefined;
  return {
    membershipId: row.membership_id,
    userId: row.id,
    username: row.username,
    name: row.name,
    email: text(row.email),
    role: row.role,
    isActive: bool(row.is_active),
    lastLoginAt: text(row.last_login_at),
    createdAt: row.created_at,
  };
}

export function listMembers(orgId: string): MemberSummary[] {
  const rows = getDb()
    .prepare(
      `SELECT m.id AS membership_id, m.role, m.created_at, u.*
       FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.org_id = ? AND m.revoked_at IS NULL
       ORDER BY m.role = 'owner' DESC, u.name COLLATE NOCASE`,
    )
    .all(orgId) as unknown as Array<
    UserRow & { membership_id: string; role: MemberRole; created_at: string }
  >;
  return rows.map((row) => ({
    membershipId: row.membership_id,
    userId: row.id,
    username: row.username,
    name: row.name,
    email: text(row.email),
    role: row.role,
    isActive: bool(row.is_active),
    lastLoginAt: text(row.last_login_at),
    createdAt: row.created_at,
  }));
}

function ownerCount(orgId: string): number {
  const row = getDb()
    .prepare(
      "SELECT COUNT(*) AS n FROM memberships WHERE org_id = ? AND role = 'owner' AND revoked_at IS NULL",
    )
    .get(orgId) as { n: number };
  return int(row.n);
}

export function updateMemberRole(orgId: string, userId: string, role: MemberRole): MemberSummary {
  const member = getMember(orgId, userId);
  if (!member) throw new AppError("not_found", "Member not found", 404);
  const next = validateRole(role);
  if (member.role === "owner" && next !== "owner" && ownerCount(orgId) <= 1) {
    throw new AppError("conflict", "An organization must keep at least one owner", 409);
  }
  getDb()
    .prepare(
      "UPDATE memberships SET role = ? WHERE org_id = ? AND user_id = ? AND revoked_at IS NULL",
    )
    .run(next, orgId, userId);
  return getMember(orgId, userId) as MemberSummary;
}

export function revokeMember(orgId: string, userId: string): void {
  const member = getMember(orgId, userId);
  if (!member) throw new AppError("not_found", "Member not found", 404);
  if (member.role === "owner" && ownerCount(orgId) <= 1) {
    throw new AppError("conflict", "An organization must keep at least one owner", 409);
  }
  getDb()
    .prepare(
      "UPDATE memberships SET revoked_at = ? WHERE org_id = ? AND user_id = ? AND revoked_at IS NULL",
    )
    .run(nowIso(), orgId, userId);
}

export type PermissionState = "default" | "grant" | "revoke";

export interface MemberPermissionState {
  membershipId: string;
  userId: string;
  role: MemberRole;
  defaults: Permission[];
  overrides: Array<{ permission: Permission; state: "grant" | "revoke" }>;
  effective: Permission[];
}

export function getMemberPermissionState(orgId: string, userId: string): MemberPermissionState {
  const member = getMember(orgId, userId);
  if (!member) throw new AppError("not_found", "Member not found", 404);
  const rows = getDb()
    .prepare("SELECT permission, revoked_at FROM membership_permissions WHERE membership_id = ?")
    .all(member.membershipId) as Array<{ permission: string; revoked_at: string | null }>;
  const overrides: MemberPermissionState["overrides"] = [];
  for (const row of rows) {
    if (!isPermission(row.permission)) continue;
    overrides.push({
      permission: row.permission,
      state: row.revoked_at ? "revoke" : "grant",
    });
  }
  const effective = effectivePermissions(
    member.role,
    rows.map((row) => ({ permission: row.permission, revokedAt: text(row.revoked_at) })),
  );
  return {
    membershipId: member.membershipId,
    userId: member.userId,
    role: member.role,
    defaults: [...ROLE_DEFAULTS[member.role]],
    overrides,
    effective: [...effective],
  };
}

function ownersWithManageMembers(orgId: string): number {
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) AS n FROM memberships m
       WHERE m.org_id = ? AND m.role = 'owner' AND m.revoked_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM membership_permissions p
           WHERE p.membership_id = m.id AND p.permission = 'manage_members' AND p.revoked_at IS NOT NULL
         )`,
    )
    .get(orgId) as { n: number };
  return int(row.n);
}

/**
 * Set one permission override for a member. `default` removes the row and
 * restores the role default. Revoking `manage_members` from the last owner is
 * refused so an organization cannot lock itself out of member management.
 */
export function setMemberPermission(
  orgId: string,
  userId: string,
  permission: Permission,
  state: PermissionState,
): MemberPermissionState {
  if (!isPermission(permission)) throw new AppError("invalid_input", "Unknown permission");
  if (state !== "default" && state !== "grant" && state !== "revoke") {
    throw new AppError("invalid_input", "Unknown permission state");
  }
  const member = getMember(orgId, userId);
  if (!member) throw new AppError("not_found", "Member not found", 404);

  if (permission === "manage_members" && state === "revoke" && member.role === "owner") {
    if (ownersWithManageMembers(orgId) <= 1) {
      throw new AppError("conflict", "The last owner must keep permission to manage members", 409);
    }
  }

  if (state === "default") {
    getDb()
      .prepare("DELETE FROM membership_permissions WHERE membership_id = ? AND permission = ?")
      .run(member.membershipId, permission);
  } else {
    const revokedAt = state === "revoke" ? nowIso() : null;
    getDb()
      .prepare(
        `INSERT INTO membership_permissions (id, membership_id, permission, revoked_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(membership_id, permission) DO UPDATE SET revoked_at = excluded.revoked_at`,
      )
      .run(randomUUID(), member.membershipId, permission, revokedAt);
  }
  return getMemberPermissionState(orgId, userId);
}

export function listUserMemberships(userId: string): MembershipSummary[] {
  const rows = getDb()
    .prepare(
      `SELECT m.*, o.name AS org_name, o.slug AS org_slug, o.status AS org_status
       FROM memberships m JOIN organizations o ON o.id = m.org_id
       WHERE m.user_id = ? AND m.revoked_at IS NULL
       ORDER BY m.created_at`,
    )
    .all(userId) as unknown as Array<
    MembershipRow & { org_name: string; org_slug: string; org_status: Organization["status"] }
  >;
  return rows.map((row) => ({
    id: row.id,
    orgId: row.org_id,
    orgName: row.org_name,
    orgSlug: row.org_slug,
    orgStatus: row.org_status,
    role: row.role,
    createdAt: row.created_at,
    revokedAt: row.revoked_at,
  }));
}

export function getSessionContext(
  userId: string,
  orgId: string | null | undefined,
): SessionContext | null {
  const user = getUserById(userId);
  if (!user?.isActive) return null;
  const versionRow = getDb()
    .prepare("SELECT session_version FROM users WHERE id = ?")
    .get(userId) as { session_version: number } | undefined;
  if (!versionRow) return null;
  const sessionVersion = int(versionRow.session_version);
  const platformAdmin = isPlatformAdmin(userId);

  if (!orgId) {
    return { user, sessionVersion, org: null, membership: null, permissions: [], platformAdmin };
  }

  const orgRow = getOrgRow(orgId);
  if (orgRow?.status !== "active") {
    return { user, sessionVersion, org: null, membership: null, permissions: [], platformAdmin };
  }
  const membership = getDb()
    .prepare("SELECT * FROM memberships WHERE org_id = ? AND user_id = ? AND revoked_at IS NULL")
    .get(orgId, userId) as MembershipRow | undefined;
  if (!membership) {
    // No active membership means no tenant identity. Do not expose the
    // organization name/slug/plan to a revoked or removed account.
    return { user, sessionVersion, org: null, membership: null, permissions: [], platformAdmin };
  }

  const overrides = getDb()
    .prepare("SELECT permission, revoked_at FROM membership_permissions WHERE membership_id = ?")
    .all(membership.id) as Array<{ permission: string; revoked_at: string | null }>;
  const permissions = effectivePermissions(
    membership.role,
    overrides.map((row) => ({ permission: row.permission, revokedAt: text(row.revoked_at) })),
  );

  const summary = listUserMemberships(userId).find((entry) => entry.orgId === orgId) ?? null;

  return {
    user,
    sessionVersion,
    org: mapOrg(orgRow),
    membership: summary,
    permissions: [...permissions],
    platformAdmin,
  };
}

export function hasPermission(context: SessionContext, permission: Permission): boolean {
  return context.permissions.includes(permission);
}

export function writeAudit(input: {
  orgId?: string | null;
  actorId?: string | null;
  actor: string;
  action: string;
  entity: string;
  entityId?: string | null;
  detail?: unknown;
}): void {
  getDb()
    .prepare(
      `INSERT INTO audit_log (id, org_id, actor_id, actor, action, entity, entity_id, detail_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      randomUUID(),
      input.orgId ?? null,
      input.actorId ?? null,
      input.actor,
      input.action,
      input.entity,
      input.entityId ?? null,
      input.detail === undefined ? null : JSON.stringify(input.detail),
      nowIso(),
    );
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

interface AuditRow {
  id: string;
  org_id: string | null;
  org_name: string | null;
  actor_id: string | null;
  actor: string;
  action: string;
  entity: string;
  entity_id: string | null;
  detail_json: string | null;
  created_at: string;
}

function mapAudit(row: AuditRow): AuditEntry {
  return {
    id: row.id,
    orgId: row.org_id,
    orgName: text(row.org_name),
    actorId: row.actor_id,
    actor: row.actor,
    action: row.action,
    entity: row.entity,
    entityId: row.entity_id,
    detail: row.detail_json ? safeJson(row.detail_json) : null,
    createdAt: row.created_at,
  };
}

const AUDIT_SELECT = `SELECT a.*, o.name AS org_name FROM audit_log a
  LEFT JOIN organizations o ON o.id = a.org_id`;

export function listAudit(orgId: string | null | undefined, limit = 50): AuditEntry[] {
  const rows = getDb()
    .prepare(
      `${AUDIT_SELECT}
       ${orgId ? "WHERE a.org_id = ?" : ""}
       ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    )
    .all(
      ...(orgId ? [orgId, Math.min(200, Math.max(1, limit))] : [Math.min(200, Math.max(1, limit))]),
    ) as unknown as AuditRow[];
  return rows.map(mapAudit);
}

export function listAuditPage(
  orgId: string | null | undefined,
  pageRequest: PageRequest = {},
): PageResult<AuditEntry> {
  const { page, pageSize, limit, offset } = normalizePageRequest(pageRequest, 200);
  const where = orgId ? "WHERE a.org_id = ?" : "";
  const scope = orgId ? [orgId] : [];
  const totalRow = getDb()
    .prepare(`SELECT COUNT(*) AS total FROM audit_log a ${where}`)
    .get(...scope) as { total: number };
  const rows = getDb()
    .prepare(
      `${AUDIT_SELECT}
       ${where}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...scope, limit, offset) as unknown as AuditRow[];
  return {
    items: rows.map(mapAudit),
    total: int(totalRow.total),
    page,
    pageSize,
  };
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export function getPlatformOverview() {
  const db = getDb();
  const count = (table: string) =>
    int((db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
  const orgs = listOrganizations(true);
  return {
    counts: {
      organizations: orgs.length,
      activeOrganizations: orgs.filter((org) => org.status === "active").length,
      users: count("users"),
      memberships: int(
        (
          db.prepare("SELECT COUNT(*) AS n FROM memberships WHERE revoked_at IS NULL").get() as {
            n: number;
          }
        ).n,
      ),
      products: count("products"),
      movements: count("movements"),
      aiProviders: count("ai_providers"),
    },
    organizations: orgs,
    recentAudit: listAudit(null, 12),
    generatedAt: nowIso(),
  };
}
