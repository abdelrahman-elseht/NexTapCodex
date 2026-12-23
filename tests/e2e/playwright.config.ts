import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";

const localWorker = "http://127.0.0.1:8787";

export default defineConfig({
  testDir: "../..",
  testMatch: "tests/e2e/**/*.spec.ts",
  fullyParallel: false,
  retries: 0,
  reporter: [["list"], ["html", { outputFolder: ".playwright-mcp/phase2-report", open: "never" }]],
  outputDir: ".playwright-mcp/phase2-results",
  snapshotPathTemplate: ".playwright-mcp/phase2-snapshots/{arg}{ext}",
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    reducedMotion: "reduce",
  },
  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, locale: "en-US" },
    },
    {
      name: "mobile-chromium",
      use: { ...devices["iPhone 13"], browserName: "chromium", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: [
    { command: `node ${resolve("tests/e2e/start-local-worker.mjs")}`, url: `${localWorker}/health`, reuseExistingServer: false, timeout: 120_000, stdout: "pipe", stderr: "pipe" },
    { command: "node ../../node_modules/vite/bin/vite.js --config ../../apps/staff/vite.config.ts --host 127.0.0.1 --port 4193 --strictPort", cwd: ".", url: "http://127.0.0.1:4193", reuseExistingServer: false, stdout: "pipe", stderr: "pipe" },
    { command: "node ../../node_modules/vite/bin/vite.js --config ../../apps/owner/vite.config.ts --host 127.0.0.1 --port 4194 --strictPort", cwd: ".", url: "http://127.0.0.1:4194", reuseExistingServer: false, stdout: "pipe", stderr: "pipe" },
  ],
});
