#!/usr/bin/env node
/**
 * Applies the Supabase auth stubs and the application schema to a disposable
 * Postgres test database.
 *
 * Usage:
 *   TEST_DATABASE_URL=postgres://... pnpm db:test:setup
 *
 * The connection string is read from TEST_DATABASE_URL, falling back to
 * SUPABASE_DB_URL. It is never printed. Both SQL files are idempotent, so this
 * is safe to run before every local test run and in CI.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// `pg` belongs to @vis/db. Resolve it from that package so the script works
// from the workspace root without a duplicate root dependency.
const require = createRequire(join(root, "packages", "db", "package.json"));
const { Client } = require("pg");

const connectionString =
  process.env.TEST_DATABASE_URL?.trim() || process.env.SUPABASE_DB_URL?.trim();
if (!connectionString) {
  console.error(
    "TEST_DATABASE_URL is not set (SUPABASE_DB_URL fallback is also empty). " +
      "Point it at a disposable Postgres database.",
  );
  process.exit(1);
}

const authStub = readFileSync(
  join(root, "packages", "db", "tests", "fixtures", "supabase-auth-stub.sql"),
  "utf8",
);
const migration = readFileSync(
  join(root, "supabase", "migrations", "0001_initial.sql"),
  "utf8",
);

const client = new Client({ connectionString, application_name: "vis-test-db-setup" });

try {
  await client.connect();
  await client.query("begin");
  try {
    await client.query(authStub);
    await client.query(migration);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  }
  console.log("Applied the Supabase auth stub and supabase/migrations/0001_initial.sql.");
  console.log("The test database schema is ready.");
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message.split(connectionString).join("[redacted connection string]"));
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
