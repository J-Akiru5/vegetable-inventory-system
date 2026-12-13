import { resetDatabase } from "./core";

/**
 * Unsupported follow-up: the SQLite reset path is retired. Reset the Supabase
 * development project instead; see the SSOT for the current procedure.
 */
try {
  resetDatabase();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
