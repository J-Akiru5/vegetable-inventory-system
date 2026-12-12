import { migrate } from "./core";

/**
 * Unsupported follow-up: schema migration belongs to the Supabase CLI
 * (`supabase/migrations/`). This script stays only so the old `db:migrate`
 * entry point fails with a clear message instead of touching SQLite.
 */
try {
  migrate();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
