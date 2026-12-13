const testDatabaseUrl =
  process.env.WEB_TEST_DATABASE_URL ?? "postgres://postgres:vis_test@127.0.0.1:5433/vis_web_test";

process.env.TEST_DATABASE_URL = testDatabaseUrl;
process.env.SUPABASE_DB_URL = testDatabaseUrl;

export default async function setup(): Promise<void> {
  const { ensureSchema } = await import("../../../../packages/db/tests/helpers/test-db");
  await ensureSchema();
}
