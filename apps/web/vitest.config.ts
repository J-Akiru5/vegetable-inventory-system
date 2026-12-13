import { defineConfig } from "vitest/config";

const testDatabaseUrl =
  process.env.WEB_TEST_DATABASE_URL ?? "postgres://postgres:vis_test@127.0.0.1:5433/vis_web_test";

export default defineConfig({
  test: {
    env: {
      TEST_DATABASE_URL: testDatabaseUrl,
      SUPABASE_DB_URL: testDatabaseUrl,
      APP_SECRET: "test-only-secret-at-least-32-characters",
    },
    globalSetup: ["./tests/helpers/global-setup.ts"],
    // The route suite shares one disposable Postgres database.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
