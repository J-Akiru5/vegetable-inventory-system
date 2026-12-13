import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const here = dirname(fileURLToPath(import.meta.url));

/**
 * The repository reads SUPABASE_DB_URL at first use. Point it at the
 * disposable test database before any src module is imported.
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres:vis_test@127.0.0.1:5433/vis_test";
process.env.SUPABASE_DB_URL = TEST_DATABASE_URL;

const { Pool } = pg;
let pool: pg.Pool | null = null;

function getPool(): pg.Pool {
  pool ??= new Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
  return pool;
}

export async function sql<T extends object = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await getPool().query(text, params);
  return result.rows as T[];
}

/**
 * Applies the Supabase auth stubs and the application schema. The migration is
 * written to be re-runnable, so this is safe on every test run.
 */
export async function ensureSchema(): Promise<void> {
  const bootstrap = readFileSync(join(here, "..", "fixtures", "supabase-auth-stub.sql"), "utf8");
  const migration = readFileSync(
    join(here, "..", "..", "..", "..", "supabase", "migrations", "0001_initial.sql"),
    "utf8",
  );
  const client = await getPool().connect();
  try {
    await client.query(bootstrap);
    await client.query(migration);
  } finally {
    client.release();
  }
}

const TABLES = [
  "movements",
  "lots",
  "products",
  "suppliers",
  "settings",
  "idempotency_keys",
  "audit_log",
  "ai_providers",
  "membership_permissions",
  "memberships",
  "platform_admins",
  "users",
  "organizations",
];

export async function resetDb(): Promise<void> {
  const now = new Date().toISOString();
  await sql(
    `TRUNCATE TABLE ${TABLES.map((table) => `public.${table}`).join(", ")}, auth.users CASCADE`,
  );
  await sql(
    `INSERT INTO public.organizations (id, name, slug, status, plan, created_at, updated_at)
     VALUES ($1, $2, $3, 'active', 'stall', $4, $4)`,
    ["org-jaro", "Jaro Green Stall", "jaro-green-stall", now],
  );
}

export async function insertAuthUser(email?: string): Promise<{ id: string; email: string }> {
  const id = randomUUID();
  const value = email ?? `test-${id.slice(0, 8)}@example.test`;
  await sql("INSERT INTO auth.users (id, email) VALUES ($1, $2)", [id, value]);
  return { id, email: value };
}

export async function closeTestDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
