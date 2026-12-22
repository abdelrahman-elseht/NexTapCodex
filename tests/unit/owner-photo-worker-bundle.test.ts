// Covers how the photo compression worker (workers/phase1-foundation/src/browser-media/automatic-compression-worker.ts) is built for the apps:
// the encoder's scripts are in the worker's own file, so a slow line asks for the WebAssembly right after the worker, with no script fetch between.
import { fileURLToPath } from "node:url";
import { build, type Rollup } from "vite";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));

describe("photo compression worker build", () => {
  it("needs no further script before the encoder's WebAssembly (the multi-threaded codec aside, which a page that is not isolated never loads)", async () => {
    const built = await build({ configFile: false, root, logLevel: "silent", worker: { format: "es" }, optimizeDeps: { noDiscovery: true },
      build: { write: false, modulePreload: false, rollupOptions: { input: `${root}workers/phase1-foundation/src/browser-media/automatic-compression-worker.ts` } } });
    const chunks = [built].flat().flatMap((result) => (result as Rollup.RollupOutput).output).filter((item): item is Rollup.OutputChunk => item.type === "chunk");
    const entry = chunks.find((chunk) => chunk.isEntry)!;
    const modules = entry.moduleIds.join("\n");
    expect(modules).toContain("@jsquash/avif/encode.js");
    expect(modules).toContain("@jsquash/avif/codec/enc/avif_enc.js");
    expect(entry.imports).toEqual([]);
    expect(entry.dynamicImports.filter((name) => !name.includes("avif_enc_mt"))).toEqual([]);
  }, 120_000);
});
