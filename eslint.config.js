import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

export default tseslint.config(
  // public/profile-assets/site/** is the owner prototype copied verbatim (see its INDEX.md): its script globals (CURRENCY, SelectPill, qrcode) and UMD vendor code are not lint-clean, and the code must not be edited.
  { ignores: ["node_modules/**", "workers/phase1-foundation/public/profile-assets/site/**", ".wrangler/**", "dist/**", "workers/phase1-foundation/public/browser-media/**", "worker-configuration.d.ts", ".tmp-*/**", ".tmp-verify/**", ".claude/**", ".agents/**", ".cursor/**", ".gemini/**", ".opencode/**", ".lavish/**", ".unlazy/**", ".impeccable/**", ".playwright-cli/**", ".playwright-mcp/**", "tests/e2e/.playwright-mcp/**", "scripts/photo-eval/run/**", "scripts/photo-eval/out/**", "scripts/menu-eval/run/**", "scripts/menu-eval/out/**"] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "error", "@typescript-eslint/consistent-type-imports": "error" },
  },
  {
    files: ["scripts/**/*.{js,mjs,cjs}"],
    languageOptions: { globals: { ...globals.node } },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // These scripts run in Node, but pass functions to page.evaluate() that execute in the browser, so both global sets apply.
    files: ["tests/perf-3g/**/*.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // The load test's real cashier pages: Node, with functions handed to the page and its service worker.
    files: ["scripts/loadtest/screens.mjs", "scripts/loadtest/screens-page.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ["workers/phase1-foundation/src/**/*.ts"],
    languageOptions: { globals: { ...globals.worker } },
  },
);
