import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { createLocalWorkerProxy } from "../shared/dev-worker-proxy";
import { tailwindAppSources } from "../shared/tailwind-sources";
import { ownerAppPrecache } from "./precache-plugin";

const root = fileURLToPath(new URL(".", import.meta.url));
/** The report a café owner opens inside Telegram: a page of its own, served at /report/. */
const reportRoot = fileURLToPath(new URL("./report/", import.meta.url));

export default defineConfig({
  root,
  // Optional: NEXTAP_VITE_CACHE_DIR moves the dependency cache off the repo (Windows can lock files under node_modules/.vite).
  ...(process.env.NEXTAP_VITE_CACHE_DIR ? { cacheDir: process.env.NEXTAP_VITE_CACHE_DIR + "/owner" } : {}),
  plugins: [react(), tailwindAppSources(root), tailwindAppSources(reportRoot, "report"), tailwindcss(), ownerAppPrecache(fileURLToPath(new URL("./public/pager-sw.js", import.meta.url)))],
  resolve: {
    alias: { "@": fileURLToPath(new URL("../../", import.meta.url)) },
  },
  // The photo compressor's Web Worker (workers/phase1-foundation/src/browser-media) is started by URL, so the dev server
  // serves it outside the import graph; apps/owner has its own package.json, so Vite's default allow list stops there.
  // Listing the allow list replaces the default, so the app folder and the shared node_modules stay on it. Dev only: the
  // build bundles the worker.
  server: {
    proxy: createLocalWorkerProxy(),
    fs: { allow: [root, fileURLToPath(new URL("../../node_modules", import.meta.url)),
      fileURLToPath(new URL("../../workers/phase1-foundation/src/browser-media", import.meta.url)),
      // the report page's typeface, and its example café, loaded in dev only
      fileURLToPath(new URL("../../workers/phase1-foundation/public/profile-assets/fonts/templates", import.meta.url)),
      fileURLToPath(new URL("../../tests/fixtures/report-page-cafe.ts", import.meta.url))] },
  },
  // Pre-bundling moves @jsquash/avif away from its .wasm file, so the AVIF encoder would load HTML instead.
  optimizeDeps: { exclude: ["@jsquash/avif"] },
  worker: { format: "es" },
  build: { outDir: "../../dist/apps/owner", emptyOutDir: false,
    rollupOptions: { input: { index: `${root}index.html`, report: `${reportRoot}index.html` } } },
});
