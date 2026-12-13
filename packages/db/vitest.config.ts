import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The suite shares one disposable Postgres database. Running files
    // sequentially keeps truncation deterministic.
    fileParallelism: false,
    globalSetup: ["./tests/helpers/global-setup.ts"],
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
