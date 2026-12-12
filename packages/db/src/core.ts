import { closePool } from "./pg";
import { AppError } from "./types";

/**
 * Foundational helpers shared by the repository, tenancy and AI modules.
 * Database access lives in `pg.ts`; this module only holds pure utilities.
 */

export const DEFAULT_ORG_ID = "org-jaro";

export function nowIso(): string {
  return new Date().toISOString();
}

export function int(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? Math.trunc(value) : 0;
  if (typeof value === "bigint") return Number(value);
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}

export function bool(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  return int(value) === 1;
}

export function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function milliValueCentavos(quantityMilli: number, unitCostCentavos: number): number {
  return Math.trunc((quantityMilli * unitCostCentavos + 500) / 1000);
}

export function requireInteger(value: unknown, field: string, min = 0): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
    throw new AppError("invalid_input", `${field} must be a whole number >= ${min}`);
  }
  return value;
}

export function optionalInteger(value: unknown, field: string, fallback: number, min = 0): number {
  if (value === undefined || value === null) return fallback;
  return requireInteger(value, field, min);
}

export function validIso(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || value.length === 0 || Number.isNaN(Date.parse(value))) {
    throw new AppError("invalid_input", `${field} must be an ISO-8601 timestamp`);
  }
  return value;
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

/** Close the PostgreSQL pool. Kept under the old name for call-site clarity. */
export async function closeDatabase(): Promise<void> {
  await closePool();
}

/**
 * The SQLite schema lifecycle is retired. The Supabase migration in
 * `supabase/migrations/` is the only schema source of truth.
 */
export function migrate(): never {
  throw new Error(
    "SQLite migrations are retired. Apply supabase/migrations/0001_initial.sql with the Supabase CLI.",
  );
}

export function resetDatabase(): never {
  throw new Error(
    "The SQLite reset path is retired. Reset the Supabase development project instead.",
  );
}
