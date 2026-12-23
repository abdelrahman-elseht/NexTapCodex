import { copyFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const codecRoot = dirname(require.resolve("@jsquash/avif/package.json"));
const workerRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../workers/phase1-foundation");
const outdir = join(workerRoot, "public/browser-media");

await build({
  absWorkingDir: workerRoot,
  entryPoints: ["src/browser-media/compress-for-upload.ts", "src/browser-media/automatic-compression-worker.ts"],
  outdir,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
});

// Emscripten loads these files relative to the generated worker URL, including the pthread module.
const codecFiles = ["avif_enc.wasm", "avif_enc_mt.wasm", "avif_enc_mt.worker.mjs", "avif_enc_mt.js"];
await Promise.all([
  ...codecFiles.map((name) => copyFile(join(codecRoot, "codec/enc", name), join(outdir, name))),
  copyFile(join(codecRoot, "LICENSE"), join(outdir, "avif-LICENSE.txt")),
]);
