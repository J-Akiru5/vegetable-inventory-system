import { randomUUID } from "node:crypto";
import { bool, int, nowIso, text, trimmed } from "./core";
import { normalizePageRequest, type PageRequest, type PageResult } from "./pagination";
import { isForeignKeyViolation, isUniqueViolation, paramList, query, withTransaction } from "./pg";
import { AppError } from "./types";

/**
 * Tenancy, identity and RBAC. Roles are tenant-scoped; platform authority is a
 * separate grant so an organization owner can never promote themselves into
 * the super-admin console.
 *
 * Identity is owned by Supabase Auth. `public.users` is a profile keyed by
 * `auth.users(id)`; this module never creates auth users or stores secrets.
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
  /**
   * Supabase Auth owns session invalidation. Kept at 0 so token payloads that
   * carry a version still compare successfully during the migration.
   */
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

interface MembershipJoinRow extends MembershipRow {
  org_name: string;
  org_slug: string;
  org_status: Organization["status"];
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

function requireUuid(value: string, field: string): string {
  if (!isUuid(value)) {
    throw new AppError("invalid_input", `${field} must be a Supabase Auth UUID`);
  }
  return value;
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

async function getOrgRow(orgId: string): Promise<OrgRow | undefined> {
  const rows = await query<OrgRow>("SELECT * FROM organizations WHERE id = $1", [orgId]);
  return rows[0];
}

export async function getOrganization(orgId: string): Promise<Organization> {
  const row = await getOrgRow(orgId);
  if (!row) throw new AppError("not_found", "Organization not found", 404);
  return mapOrg(row);
}

export async function getUserById(userId: string): Promise<PlatformUser | undefined> {
  if (!isUuid(userId)) return undefined;
  const rows = await query<UserRow>("SELECT * FROM users WHERE id = $1", [userId]);
  const row = rows[0];
  return row ? mapUser(row) : undefined;
}

export interface CreateProfileInput {
  /** Supabase Auth user id (`auth.users.id`). */
  id: string;
  username: string;
  name: string;
  email?: string | null;
  isActive?: boolean;
}

/**
 * Create the public profile for an auth user. The caller creates the Supabase
 * Auth user first (service role or sign-up) and passes its id here.
 */
export async function createProfile(input: CreateProfileInput): Promise<PlatformUser> {
  const id = requireUuid(trimmed(input.id), "id");
  const username = validateUsername(input.username);
  const name = trimmed(input.name);
  if (!name) throw new AppError("invalid_input", "Name is required");
  const email = trimmed(input.email) || null;
  const at = nowIso();
  try {
    await query(
      `INSERT INTO users (id, username, email, name, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, username, email, name, input.isActive === false ? 0 : 1, at, at],
    );
  } catch (error) {
    if (isUniqueViolation(error, "users_username_key")) {
      throw new AppError("conflict", "Username already exists", 409);
    }
    if (isUniqueViolation(error, "users_email_key")) {
      throw new AppError("conflict", "Email already exists", 409);
    }
    if (isUniqueViolation(error, "users_pkey")) {
      throw new AppError("conflict", "A profile already exists for that auth user", 409);
    }
    if (isForeignKeyViolation(error, "users_id_fkey")) {
      throw new AppError(
        "invalid_input",
        "The Supabase Auth user does not exist; create it before the profile",
      );
    }
    throw error;
  }
  return (await getUserById(id)) as PlatformUser;
}

/**
 * Compatibility alias for the old user-creation entry point. It now only
 * creates the profile row and requires the Supabase Auth id.
 */
export async function createUser(input: CreateProfileInput): Promise<PlatformUser> {
  return createProfile(input);
}

export async function updateUser(
  userId: string,
  patch: { name?: string; email?: string | null; isActive?: boolean },
): Promise<PlatformUser> {
  const current = await getUserById(userId);
  if (!current) throw new AppError("not_found", "User not found", 404);
  const params = paramList();
  const fields: string[] = [];
  if (patch.name !== undefined) {
    const name = trimmed(patch.name);
    if (!name) throw new AppError("invalid_input", "Name is required");
    fields.push(`name = ${params.add(name)}`);
  }
  if (patch.email !== undefined) {
    fields.push(`email = ${params.add(trimmed(patch.email) || null)}`);
  }
  if (patch.isActive !== undefined) {
    fields.push(`is_active = ${params.add(patch.isActive ? 1 : 0)}`);
  }
  if (fields.length > 0) {
    fields.push(`updated_at = ${params.add(nowIso())}`);
    params.add(userId);
    try {
      await query(`UPDATE users SET ${fields.join(", ")} WHERE id = $${params.values.length}`, [
        ...params.values,
      ]);
    } catch (error) {
      if (isUniqueViolation(error, "users_email_key")) {
        throw new AppError("conflict", "Email already exists", 409);
      }
      throw error;
    }
  }
  return (await getUserById(userId)) as PlatformUser;
}

function authMoved(): never {
  throw new AppError(
    "auth_moved",
    "PIN authentication has moved to Supabase Auth; use the Supabase client instead",
    410,
  );
}

/** @deprecated PIN login is retired. Use Supabase Auth. */
export async function authenticateUser(
  _login: string,
  _pin: string,
): Promise<{ user: PlatformUser } | { error: "unknown" | "pin" | "inactive" }> {
  return authMoved();
}

/** @deprecated PIN verification is retired. Use Supabase Auth. */
export async function verifyUserPin(_userId: string, _pin: string): Promise<boolean> {
  return authMoved();
}

/** @deprecated PIN-only login is retired. Use Supabase Auth. */
export async function authenticateByPin(_pin: string): Promise<PlatformUser[]> {
  return authMoved();
}

export async function recordLogin(userId: string): Promise<void> {
  if (!isUuid(userId)) return;
  const at = nowIso();
  await query("UPDATE users SET last_login_at = $1, updated_at = $2 WHERE id = $3", [
    at,
    at,
    userId,
  ]);
}

export type PlatformUserSummary = PlatformUser & {
  memberships: MembershipSummary[];
  platformAdmin: boolean;
};

function activePlatformAdmin(row: {
  revoked_at: string | null;
  expires_at: string | null;
}): boolean {
  if (row.revoked_at) return false;
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) return false;
  return true;
}

async function enrichUsers(rows: UserRow[]): Promise<PlatformUserSummary[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const [memberships, admins] = await Promise.all([
    query<MembershipJoinRow>(
      `SELECT m.*, o.name AS org_name, o.slug AS org_slug, o.status AS org_status
       FROM memberships m JOIN organizations o ON o.id = m.org_id
       WHERE m.user_id = ANY($1::uuid[]) AND m.revoked_at IS NULL
       ORDER BY m.created_at`,
      [ids],
    ),
    query<{ user_id: string; revoked_at: string | null; expires_at: string | null }>(
      "SELECT user_id, revoked_at, expires_at FROM platform_admins WHERE user_id = ANY($1::uuid[])",
      [ids],
    ),
  ]);
  const byUser = new Map<string, MembershipSummary[]>();
  for (const row of memberships) {
    const list = byUser.get(row.user_id) ?? [];
    list.push({
      id: row.id,
      orgId: row.org_id,
      orgName: row.org_name,
      orgSlug: row.org_slug,
      orgStatus: row.org_status,
      role: row.role,
      createdAt: row.created_at,
      revokedAt: row.revoked_at,
    });
    byUser.set(row.user_id, list);
  }
  const adminIds = new Set(admins.filter(activePlatformAdmin).map((row) => row.user_id));
  return rows.map((row) => ({
    ...mapUser(row),
    memberships: byUser.get(row.id) ?? [],
    platformAdmin: adminIds.has(row.id),
  }));
}

export async function listUsers(): Promise<PlatformUserSummary[]> {
  const rows = await query<UserRow>(
    "SELECT * FROM users ORDER BY lower(name), lower(username), id",
  );
  return enrichUsers(rows);
}

export async function listUsersPage(
  pageRequest: PageRequest = {},
): Promise<PageResult<PlatformUserSummary>> {
  const { page, pageSize, limit, offset } = normalizePageRequest(pageRequest);
  const [totalRows, rows] = await Promise.all([
    query("SELECT COUNT(*) AS total FROM users"),
    query<UserRow>(
      `SELECT * FROM users
       ORDER BY lower(name), lower(username), id
       LIMIT $1 OFFSET $2`,
      [limit, offset],
    ),
  ]);
  return {
    items: await enrichUsers(rows),
    total: int(totalRows[0]?.total),
    page,
    pageSize,
  };
}

export async function isPlatformAdmin(userId: string): Promise<boolean> {
  if (!isUuid(userId)) return false;
  const rows = await query<{ revoked_at: string | null; expires_at: string | null }>(
    "SELECT revoked_at, expires_at FROM platform_admins WHERE user_id = $1",
    [userId],
  );
  const row = rows[0];
  return row ? activePlatformAdmin(row) : false;
}

export async function setPlatformAdmin(userId: string, enabled: boolean): Promise<void> {
  const user = await getUserById(userId);
  if (!user) throw new AppError("not_found", "User not found", 404);
  const existing = (
    await query<{ id: string }>("SELECT id FROM platform_admins WHERE user_id = $1", [userId])
  )[0];
  if (enabled) {
    if (existing) {
      await query(
        "UPDATE platform_admins SET revoked_at = NULL, expires_at = NULL WHERE user_id = $1",
        [userId],
      );
    } else {
      await query("INSERT INTO platform_admins (id, user_id, created_at) VALUES ($1, $2, $3)", [
        randomUUID(),
        userId,
        nowIso(),
      ]);
    }
  } else if (existing) {
    await query("UPDATE platform_admins SET revoked_at = $1 WHERE user_id = $2", [
      nowIso(),
      userId,
    ]);
  }
}

export async function createOrganization(input: {
  name: string;
  slug?: string;
  plan?: Organization["plan"];
  status?: Organization["status"];
}): Promise<Organization> {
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
    await withTransaction(async (db) => {
      await db.query(
        `INSERT INTO organizations (id, name, slug, status, plan, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, name, slug, status, plan, at, at],
      );
      const defaults: Array<[string, string]> = [
        ["storeName", name],
        ["currency", "PHP"],
        ["lowStockDefaultMilli", "2000"],
        ["expiryWarningDays", "3"],
      ];
      for (const [key, value] of defaults) {
        await db.query(
          `INSERT INTO settings (org_id, key, value) VALUES ($1, $2, $3)
           ON CONFLICT (org_id, key) DO NOTHING`,
          [id, key, value],
        );
      }
    });
  } catch (error) {
    if (isUniqueViolation(error, "organizations_slug_key")) {
      throw new AppError("conflict", "That organization slug is already taken", 409);
    }
    throw error;
  }
  return getOrganization(id);
}

export async function updateOrganization(
  orgId: string,
  patch: {
    name?: string;
    slug?: string;
    status?: Organization["status"];
    plan?: Organization["plan"];
  },
): Promise<Organization> {
  await getOrganization(orgId);
  const params = paramList();
  const fields: string[] = [];
  if (patch.name !== undefined) {
    const name = trimmed(patch.name);
    if (!name) throw new AppError("invalid_input", "Name is required");
    fields.push(`name = ${params.add(name)}`);
  }
  if (patch.slug !== undefined) {
    const slug = slugify(patch.slug);
    if (!slug) throw new AppError("invalid_input", "Slug is required");
    fields.push(`slug = ${params.add(slug)}`);
  }
  if (patch.status !== undefined) {
    if (!["active", "suspended", "archived"].includes(patch.status)) {
      throw new AppError("invalid_input", "Unknown status");
    }
    fields.push(`status = ${params.add(patch.status)}`);
  }
  if (patch.plan !== undefined) {
    if (!["stall", "market", "network"].includes(patch.plan)) {
      throw new AppError("invalid_input", "Unknown plan");
    }
    fields.push(`plan = ${params.add(patch.plan)}`);
  }
  if (fields.length > 0) {
    fields.push(`updated_at = ${params.add(nowIso())}`);
    params.add(orgId);
    try {
      await query(
        `UPDATE organizations SET ${fields.join(", ")} WHERE id = $${params.values.length}`,
        params.values,
      );
    } catch (error) {
      if (isUniqueViolation(error, "organizations_slug_key")) {
        throw new AppError("conflict", "That organization slug is already taken", 409);
      }
      throw error;
    }
  }
  return getOrganization(orgId);
}

export async function listOrganizations(includeArchived = true): Promise<OrganizationSummary[]> {
  const rows = await query<
    OrgRow & {
      member_count: number;
      product_count: number;
      movement_count: number;
      last_activity_at: string | null;
    }
  >(
    `SELECT o.*,
       (SELECT COUNT(*) FROM memberships m WHERE m.org_id = o.id AND m.revoked_at IS NULL) AS member_count,
       (SELECT COUNT(*) FROM products p WHERE p.org_id = o.id AND p.is_active = 1) AS product_count,
       (SELECT COUNT(*) FROM movements mv WHERE mv.org_id = o.id) AS movement_count,
       (SELECT MAX(created_at) FROM movements mv WHERE mv.org_id = o.id) AS last_activity_at
     FROM organizations o
     ${includeArchived ? "" : "WHERE o.status <> 'archived'"}
     ORDER BY o.created_at`,
  );
  return rows.map((row) => ({
    ...mapOrg(row),
    memberCount: int(row.member_count),
    productCount: int(row.product_count),
    movementCount: int(row.movement_count),
    lastActivityAt: text(row.last_activity_at),
  }));
}

export async function addMember(
  orgId: string,
  userId: string,
  role: MemberRole,
): Promise<MemberSummary> {
  await getOrganization(orgId);
  const user = await getUserById(userId);
  if (!user) throw new AppError("not_found", "User not found", 404);
  await query(
    `INSERT INTO memberships (id, org_id, user_id, role, created_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (org_id, user_id) DO UPDATE SET role = excluded.role, revoked_at = NULL`,
    [randomUUID(), orgId, userId, validateRole(role), nowIso()],
  );
  return (await getMember(orgId, userId)) as MemberSummary;
}

export interface CreateMemberInput {
  /** Supabase Auth user id. Create the auth user before calling this. */
  userId: string;
  role: MemberRole;
  /** Used to create the profile when it does not exist yet. */
  username?: string;
  name?: string;
  email?: string | null;
}

/**
 * Attach an existing Supabase Auth user to a tenant. When the public profile
 * has not been created yet, pass `username` and `name` and it will be created
 * first. This function never creates Supabase Auth users or credentials.
 */
export async function createMember(
  orgId: string,
  input: CreateMemberInput,
): Promise<MemberSummary> {
  const user = await getUserById(input.userId);
  if (!user) {
    if (!input.username || !input.name) {
      throw new AppError(
        "not_found",
        "Create the Supabase Auth user and profile before adding this member",
        404,
      );
    }
    await createProfile({
      id: input.userId,
      username: input.username,
      name: input.name,
      email: input.email,
    });
  }
  return addMember(orgId, input.userId, input.role);
}

interface MemberRow {
  membership_id: string;
  role: MemberRole;
  member_created_at: string;
  id: string;
  username: string;
  email: string | null;
  name: string;
  is_active: number;
  last_login_at: string | null;
}

const MEMBER_SELECT = `SELECT m.id AS membership_id, m.role, m.created_at AS member_created_at,
  u.id, u.username, u.email, u.name, u.is_active, u.last_login_at
  FROM memberships m JOIN users u ON u.id = m.user_id`;

function mapMember(row: MemberRow): MemberSummary {
  return {
    membershipId: row.membership_id,
    userId: row.id,
    username: row.username,
    name: row.name,
    email: text(row.email),
    role: row.role,
    isActive: bool(row.is_active),
    lastLoginAt: text(row.last_login_at),
    createdAt: row.member_created_at,
  };
}

export async function getMember(orgId: string, userId: string): Promise<MemberSummary | undefined> {
  if (!isUuid(userId)) return undefined;
  const rows = await query<MemberRow>(
    `${MEMBER_SELECT}
     WHERE m.org_id = $1 AND m.user_id = $2 AND m.revoked_at IS NULL`,
    [orgId, userId],
  );
  const row = rows[0];
  return row ? mapMember(row) : undefined;
}

export async function listMembers(orgId: string): Promise<MemberSummary[]> {
  const rows = await query<MemberRow>(
    `${MEMBER_SELECT}
     WHERE m.org_id = $1 AND m.revoked_at IS NULL
     ORDER BY CASE WHEN m.role = 'owner' THEN 0 ELSE 1 END, lower(u.name)`,
    [orgId],
  );
  return rows.map(mapMember);
}

async function ownerCount(orgId: string): Promise<number> {
  const rows = await query(
    "SELECT COUNT(*) AS n FROM memberships WHERE org_id = $1 AND role = 'owner' AND revoked_at IS NULL",
    [orgId],
  );
  return int(rows[0]?.n);
}

export async function updateMemberRole(
  orgId: string,
  userId: string,
  role: MemberRole,
): Promise<MemberSummary> {
  const member = await getMember(orgId, userId);
  if (!member) throw new AppError("not_found", "Member not found", 404);
  const next = validateRole(role);
  if (member.role === "owner" && next !== "owner" && (await ownerCount(orgId)) <= 1) {
    throw new AppError("conflict", "An organization must keep at least one owner", 409);
  }
  await query(
    "UPDATE memberships SET role = $1 WHERE org_id = $2 AND user_id = $3 AND revoked_at IS NULL",
    [next, orgId, userId],
  );
  return (await getMember(orgId, userId)) as MemberSummary;
}

export async function revokeMember(orgId: string, userId: string): Promise<void> {
  const member = await getMember(orgId, userId);
  if (!member) throw new AppError("not_found", "Member not found", 404);
  if (member.role === "owner" && (await ownerCount(orgId)) <= 1) {
    throw new AppError("conflict", "An organization must keep at least one owner", 409);
  }
  await query(
    "UPDATE memberships SET revoked_at = $1 WHERE org_id = $2 AND user_id = $3 AND revoked_at IS NULL",
    [nowIso(), orgId, userId],
  );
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

export async function getMemberPermissionState(
  orgId: string,
  userId: string,
): Promise<MemberPermissionState> {
  const member = await getMember(orgId, userId);
  if (!member) throw new AppError("not_found", "Member not found", 404);
  const rows = await query<{ permission: string; revoked_at: string | null }>(
    "SELECT permission, revoked_at FROM membership_permissions WHERE membership_id = $1",
    [member.membershipId],
  );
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

async function ownersWithManageMembers(orgId: string): Promise<number> {
  const rows = await query(
    `SELECT COUNT(*) AS n FROM memberships m
     WHERE m.org_id = $1 AND m.role = 'owner' AND m.revoked_at IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM membership_permissions p
         WHERE p.membership_id = m.id AND p.permission = 'manage_members' AND p.revoked_at IS NOT NULL
       )`,
    [orgId],
  );
  return int(rows[0]?.n);
}

/**
 * Set one permission override for a member. `default` removes the row and
 * restores the role default. Revoking `manage_members` from the last owner is
 * refused so an organization cannot lock itself out of member management.
 */
export async function setMemberPermission(
  orgId: string,
  userId: string,
  permission: Permission,
  state: PermissionState,
): Promise<MemberPermissionState> {
  if (!isPermission(permission)) throw new AppError("invalid_input", "Unknown permission");
  if (state !== "default" && state !== "grant" && state !== "revoke") {
    throw new AppError("invalid_input", "Unknown permission state");
  }
  const member = await getMember(orgId, userId);
  if (!member) throw new AppError("not_found", "Member not found", 404);

  if (
    permission === "manage_members" &&
    state === "revoke" &&
    member.role === "owner" &&
    (await ownersWithManageMembers(orgId)) <= 1
  ) {
    throw new AppError("conflict", "The last owner must keep permission to manage members", 409);
  }

  if (state === "default") {
    await query("DELETE FROM membership_permissions WHERE membership_id = $1 AND permission = $2", [
      member.membershipId,
      permission,
    ]);
  } else {
    const revokedAt = state === "revoke" ? nowIso() : null;
    await query(
      `INSERT INTO membership_permissions (id, membership_id, permission, revoked_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (membership_id, permission) DO UPDATE SET revoked_at = excluded.revoked_at`,
      [randomUUID(), member.membershipId, permission, revokedAt],
    );
  }
  return getMemberPermissionState(orgId, userId);
}

export async function listUserMemberships(userId: string): Promise<MembershipSummary[]> {
  if (!isUuid(userId)) return [];
  const rows = await query<MembershipJoinRow>(
    `SELECT m.*, o.name AS org_name, o.slug AS org_slug, o.status AS org_status
     FROM memberships m JOIN organizations o ON o.id = m.org_id
     WHERE m.user_id = $1 AND m.revoked_at IS NULL
     ORDER BY m.created_at`,
    [userId],
  );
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

export async function getSessionContext(
  userId: string,
  orgId: string | null | undefined,
): Promise<SessionContext | null> {
  const user = await getUserById(userId);
  if (!user?.isActive) return null;
  const platformAdmin = await isPlatformAdmin(userId);

  if (!orgId) {
    return {
      user,
      sessionVersion: 0,
      org: null,
      membership: null,
      permissions: [],
      platformAdmin,
    };
  }

  const orgRow = await getOrgRow(orgId);
  if (orgRow?.status !== "active") {
    return {
      user,
      sessionVersion: 0,
      org: null,
      membership: null,
      permissions: [],
      platformAdmin,
    };
  }
  const membership = (
    await query<MembershipRow>(
      "SELECT * FROM memberships WHERE org_id = $1 AND user_id = $2 AND revoked_at IS NULL",
      [orgId, userId],
    )
  )[0];
  if (!membership) {
    // No active membership means no tenant identity. Do not expose the
    // organization name/slug/plan to a revoked or removed account.
    return {
      user,
      sessionVersion: 0,
      org: null,
      membership: null,
      permissions: [],
      platformAdmin,
    };
  }

  const overrides = await query<{ permission: string; revoked_at: string | null }>(
    "SELECT permission, revoked_at FROM membership_permissions WHERE membership_id = $1",
    [membership.id],
  );
  const permissions = effectivePermissions(
    membership.role,
    overrides.map((row) => ({ permission: row.permission, revokedAt: text(row.revoked_at) })),
  );

  const summary: MembershipSummary = {
    id: membership.id,
    orgId: membership.org_id,
    orgName: orgRow.name,
    orgSlug: orgRow.slug,
    orgStatus: orgRow.status,
    role: membership.role,
    createdAt: membership.created_at,
    revokedAt: membership.revoked_at,
  };

  return {
    user,
    sessionVersion: 0,
    org: mapOrg(orgRow),
    membership: summary,
    permissions: [...permissions],
    platformAdmin,
  };
}

export function hasPermission(context: SessionContext, permission: Permission): boolean {
  return context.permissions.includes(permission);
}

export async function writeAudit(input: {
  orgId?: string | null;
  actorId?: string | null;
  actor: string;
  action: string;
  entity: string;
  entityId?: string | null;
  detail?: unknown;
}): Promise<void> {
  await query(
    `INSERT INTO audit_log (id, org_id, actor_id, actor, action, entity, entity_id, detail_json, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      randomUUID(),
      input.orgId ?? null,
      input.actorId ?? null,
      input.actor,
      input.action,
      input.entity,
      input.entityId ?? null,
      input.detail === undefined ? null : JSON.stringify(input.detail),
      nowIso(),
    ],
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

export async function listAudit(
  orgId: string | null | undefined,
  limit = 50,
): Promise<AuditEntry[]> {
  const bounded = Math.min(200, Math.max(1, limit));
  const rows = await query<AuditRow>(
    `${AUDIT_SELECT}
     ${orgId ? "WHERE a.org_id = $1" : ""}
     ORDER BY a.created_at DESC, a.id DESC LIMIT $${orgId ? 2 : 1}`,
    orgId ? [orgId, bounded] : [bounded],
  );
  return rows.map(mapAudit);
}

export async function listAuditPage(
  orgId: string | null | undefined,
  pageRequest: PageRequest = {},
): Promise<PageResult<AuditEntry>> {
  const { page, pageSize, limit, offset } = normalizePageRequest(pageRequest, 200);
  const where = orgId ? "WHERE a.org_id = $1" : "";
  const scope = orgId ? [orgId] : [];
  const limitPlaceholder = `$${scope.length + 1}`;
  const offsetPlaceholder = `$${scope.length + 2}`;
  const [totalRows, rows] = await Promise.all([
    query<{ total: number }>(`SELECT COUNT(*) AS total FROM audit_log a ${where}`, scope),
    query<AuditRow>(
      `${AUDIT_SELECT}
       ${where}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`,
      [...scope, limit, offset],
    ),
  ]);
  return {
    items: rows.map(mapAudit),
    total: int(totalRows[0]?.total),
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

export async function getPlatformOverview() {
  const [countsRows, organizations, recentAudit] = await Promise.all([
    query<{
      users: string;
      memberships: string;
      products: string;
      movements: string;
      ai_providers: string;
    }>(`SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM memberships WHERE revoked_at IS NULL) AS memberships,
        (SELECT COUNT(*) FROM products) AS products,
        (SELECT COUNT(*) FROM movements) AS movements,
        (SELECT COUNT(*) FROM ai_providers) AS ai_providers`),
    listOrganizations(true),
    listAudit(null, 12),
  ]);
  const counts = countsRows[0] ?? {};
  return {
    counts: {
      organizations: organizations.length,
      activeOrganizations: organizations.filter((org) => org.status === "active").length,
      users: int(counts.users),
      memberships: int(counts.memberships),
      products: int(counts.products),
      movements: int(counts.movements),
      aiProviders: int(counts.ai_providers),
    },
    organizations,
    recentAudit,
    generatedAt: nowIso(),
  };
}
