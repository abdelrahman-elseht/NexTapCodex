import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  // "cloudflare:workers" exists only in the Workers runtime; the tests get a stand-in base class.
  resolve: { alias: { "@": root, "cloudflare:workers": `${root}tests/fixtures/cloudflare-workers-stub.ts` } },
  test: {
    environment: "node",
    include: [
      "tests/unit/**/*.test.ts",
      "tests/integration/phase1-*.test.ts",
      "tests/integration/phase2-contracts/**/*.test.ts",
      "tests/integration/phase2-schema/**/*.test.ts",
      "tests/integration/phase2-publication-brand/**/*.test.ts",
      "tests/ui/**/*.test.{ts,tsx}",
    ],
    exclude: ["tests/integration/phase1-local-backup-restore.test.ts"],
    testTimeout: 90_000,
    hookTimeout: 90_000,
  },
});
