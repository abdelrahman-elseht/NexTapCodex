import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { createLocalWorkerProxy } from "../shared/dev-worker-proxy";
import { tailwindAppSources } from "../shared/tailwind-sources";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  root,
  // Optional: NEXTAP_VITE_CACHE_DIR moves the dependency cache off the repo (Windows can lock files under node_modules/.vite).
  ...(process.env.NEXTAP_VITE_CACHE_DIR ? { cacheDir: process.env.NEXTAP_VITE_CACHE_DIR + "/staff" } : {}),
  plugins: [react(), tailwindAppSources(root), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("../../", import.meta.url)) },
  },
  server: { proxy: createLocalWorkerProxy() },
  // Pre-bundling moves @jsquash/avif away from its .wasm file, so the AVIF encoder would load HTML instead.
  optimizeDeps: { exclude: ["@jsquash/avif"] },
  worker: { format: "es" },
  build: { outDir: "../../dist/apps/staff", emptyOutDir: false },
});
