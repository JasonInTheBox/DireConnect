import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    exclude: [...configDefaults.exclude, "**/dist/**", "e2e/**", "e2e-customer/**", "integration/**", "packages/db/tests/**"],
    setupFiles: ["./vitest.setup.ts"],
  },
});
