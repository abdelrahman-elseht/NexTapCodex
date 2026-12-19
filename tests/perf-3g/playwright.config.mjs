// Ownership: Playwright config for the 3G/weak-CPU review of the customer page (tests/perf-3g/INDEX.md). One phone-sized
// Chromium, motion on, one worker. The profile (CPU slowdown, network) is chosen per run by PERF_PROFILE and applied by
// the spec through Chrome DevTools Protocol; PERF_RECORD=1 records video. Starts the same local Worker as the E2E specs
// and the production-like proxy in front of it. Run from the repository root:
//   PERF_PROFILE=weak npx playwright test -c tests/perf-3g/playwright.config.mjs
import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";

// A browser without AVIF needs the demo photos published with WebP twins (prod-like-proxy.mjs, PERF_TWINS).
if (process.env.PERF_NO_AVIF === "1") process.env.PERF_TWINS = "1";
const record = process.env.PERF_RECORD === "1";
const outDir = resolve(process.env.PERF_OUT || "perf-out");
// PERF_H2=1: the proxy speaks HTTPS and HTTP/2 with a throwaway certificate, which the browser and Node accept (localhost only).
const h2 = process.env.PERF_H2 === "1";
if (h2) process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
const proxyUrl = `${h2 ? "https" : "http"}://127.0.0.1:8790`;

export default defineConfig({
  testDir: ".",
  testMatch: "customer-3g.spec.mjs",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90 * 60_000,
  reporter: [["list"]],
  outputDir: resolve(outDir, "pw-output"),
  use: {
    browserName: "chromium",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "en-US",
    userAgent: "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    reducedMotion: "no-preference",
    acceptDownloads: true,
    actionTimeout: 20_000,
    navigationTimeout: 180_000,
    trace: "off",
    screenshot: "off",
    video: record ? { mode: "on", size: { width: 390, height: 844 } } : "off",
    ...(h2 ? { ignoreHTTPSErrors: true, launchOptions: { args: ["--ignore-certificate-errors"] } } : {}),
  },
  webServer: [
    { command: `node ${resolve("tests/e2e/start-local-worker.mjs")}`, url: "http://127.0.0.1:8787/health", reuseExistingServer: false, timeout: 240_000, stdout: "pipe", stderr: "pipe" },
    { command: `node ${resolve("tests/perf-3g/prod-like-proxy.mjs")}`, url: `${proxyUrl}/health`, ignoreHTTPSErrors: true, reuseExistingServer: false, timeout: 60_000, stdout: "pipe", stderr: "pipe" },
  ],
});
