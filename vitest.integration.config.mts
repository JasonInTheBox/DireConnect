import { defineConfig } from "vitest/config";

// Never inherit application secrets or database destinations from dotenv.
const database = "postgresql://postgres:local_review_only@127.0.0.1:55432/direconnect_test";
export default defineConfig({
  test: {
    include: ["integration/**/*.test.ts", "packages/db/tests/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 15000,
    setupFiles: ["./vitest.setup.ts"],
    env: {
      DATABASE_URL: database,
      QUOTA_TEST_DATABASE_URL: database,
      REDIS_URL: "redis://127.0.0.1:56379/14",
      MESSAGE_MODE: "fake",
      NODE_ENV: "test",
    },
  },
});
