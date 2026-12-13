import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The suite shares one disposable Postgres database. Vitest 5 no longer
    // honours `fileParallelism`; a single worker keeps truncation deterministic.
    maxWorkers: 1,
    globalSetup: ["./tests/helpers/global-setup.ts"],
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
