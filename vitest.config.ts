import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/integration/phase1-*.test.ts"],
    exclude: ["tests/integration/phase1-local-backup-restore.test.ts"],
    testTimeout: 90_000,
    hookTimeout: 90_000,
  },
});
