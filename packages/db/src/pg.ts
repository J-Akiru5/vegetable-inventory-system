import type { Pool as PgPool, PoolConfig } from "pg";
import pg from "pg";

/**
 * PostgreSQL access for the shared Supabase schema.
 *
 * The application connects with a small server-side pool. The connection
 * string is read from `SUPABASE_DB_URL` (falling back to `DATABASE_URL` for a
 * disposable test harness) and is never logged or returned to callers.
 */

const { Pool } = pg;

export interface SqlExecutor {
  query<T extends object = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
}

let pool: PgPool | null = null;

function connectionString(): string {
  const value = process.env.SUPABASE_DB_URL ?? process.env.DATABASE_URL;
  if (!value || value.trim().length === 0) {
    throw new Error(
      "SUPABASE_DB_URL is not configured. Set it to the Supabase Postgres connection string.",
    );
  }
  return value.trim();
}

/**
 * Supabase requires TLS for remote connections. A local harness (localhost or
 * a unix socket) usually has no certificate, so it connects without TLS.
 */
function sslFor(value: string): PoolConfig["ssl"] {
  let host = "";
  try {
    host = new URL(value).hostname;
  } catch {
    return { rejectUnauthorized: false };
  }
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return undefined;
  return { rejectUnauthorized: false };
}

export function getPool(): PgPool {
  if (pool) return pool;
  const value = connectionString();
  pool = new Pool({
    connectionString: value,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
    application_name: "vis-db",
    ssl: sslFor(value),
  });
  pool.on("error", (error: Error) => {
    // Never include the connection string or SQL values in the log.
    console.error(`[db] idle client error: ${error.message}`);
  });
  return pool;
}

/** Run one statement and return its rows. Parameters use $1, $2, ... */
export async function query<T extends object = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await getPool().query(text, params);
  return result.rows as T[];
}

/**
 * Run `fn` inside a transaction. The callback receives an executor bound to the
 * same client so every statement in the unit of work sees one snapshot.
 */
export async function withTransaction<T>(fn: (db: SqlExecutor) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  const executor: SqlExecutor = {
    async query<R extends object = Record<string, unknown>>(text: string, params: unknown[] = []) {
      const result = await client.query(text, params);
      return result.rows as R[];
    },
  };
  try {
    await client.query("begin");
    const result = await fn(executor);
    await client.query("commit");
    return result;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      // Keep the original failure; a broken connection cannot roll back.
    }
    throw error;
  } finally {
    client.release();
  }
}

/** Close the singleton pool, for tests and graceful shutdown. */
export async function closePool(): Promise<void> {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}

export interface ParameterList {
  readonly values: unknown[];
  add(value: unknown): string;
}

/** Builds positional placeholders without hand-numbering every call. */
export function paramList(): ParameterList {
  const values: unknown[] = [];
  return {
    values,
    add(value: unknown): string {
      values.push(value);
      return `$${values.length}`;
    },
  };
}

interface PgErrorShape {
  code?: unknown;
  constraint?: unknown;
}

function errorShape(error: unknown): PgErrorShape | null {
  return error && typeof error === "object" ? (error as PgErrorShape) : null;
}

export function pgErrorCode(error: unknown): string | null {
  const code = errorShape(error)?.code;
  return typeof code === "string" ? code : null;
}

export function pgConstraint(error: unknown): string | null {
  const constraint = errorShape(error)?.constraint;
  return typeof constraint === "string" ? constraint : null;
}

/** True for a unique-violation, optionally limited to one named constraint. */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  if (pgErrorCode(error) !== "23505") return false;
  return constraint ? pgConstraint(error) === constraint : true;
}

/** True for a foreign-key violation, optionally limited to one constraint. */
export function isForeignKeyViolation(error: unknown, constraint?: string): boolean {
  if (pgErrorCode(error) !== "23503") return false;
  return constraint ? pgConstraint(error) === constraint : true;
}
