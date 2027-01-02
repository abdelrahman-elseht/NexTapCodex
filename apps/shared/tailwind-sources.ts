import { fileURLToPath } from "node:url";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { build } from "esbuild";
import type { Plugin } from "vite";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
const stylesId = join(repoRoot, "components", "styles.css").replaceAll("\\", "/");
// Only the shared stylesheet carries `@import "tailwindcss"`; the build rewrites its first two lines for one app.
const sourceLines = /@import "tailwindcss";\s*@source "[^"]*";/;

/** The app's own code as it ships: its entry bundled, tree-shaken and minified by esbuild, with lazy routes split out.
 *  npm packages stay external, as Tailwind's folder scan always skipped node_modules; CSS, assets and `?url`/`?worker`
 *  imports are leaves. Minifying drops comments, unused exports and local names, so the words left are mostly the
 *  strings the app renders. `files` lists the repo source files the bundle reached. */
export async function shippedAppCode(appRoot: string) {
  const result = await build({
    entryPoints: [join(appRoot, "main.tsx")], absWorkingDir: repoRoot, outdir: join(repoRoot, "out"), write: false,
    bundle: true, splitting: true, minify: true, format: "esm", platform: "browser", packages: "external",
    jsx: "automatic", metafile: true, logLevel: "silent",
    loader: { ".css": "empty", ".svg": "empty", ".png": "empty", ".webp": "empty", ".wasm": "empty", ".woff2": "empty" },
    plugins: [{
      name: "nextap-app-code",
      setup(graph) {
        graph.onResolve({ filter: /\?/ }, (args) => ({ path: args.path, external: true }));
        graph.onResolve({ filter: /^@\// }, (args) => graph.resolve(`./${args.path.slice(2)}`, { resolveDir: repoRoot, kind: args.kind }));
      },
    }],
  });
  return {
    chunks: result.outputFiles.map((file) => file.text),
    files: Object.keys(result.metafile.inputs).map((file) => join(repoRoot, file)).sort(),
  };
}

/** Build only: Tailwind emits the classes of the code this app ships, instead of scanning its folder plus all of
 *  apps/shared (which put the other app's and unused shared components' classes in both stylesheets). `source(none)`
 *  turns the folder scan off and one `@source` points at the app's code, written by esbuild under node_modules/.cache.
 *  Dev keeps the folder scan so files added while the server runs get their classes. Put it before tailwindcss(). */
/** `page`: a second page in the same build with a stylesheet of its own; its main.tsx imports "styles.css?<page>". */
export function tailwindAppSources(appRoot: string, page = ""): Plugin {
  // beside the other apps' folders, never inside one: an app's scan reads its whole folder
  const app = relative(join(repoRoot, "apps"), appRoot).replaceAll("\\", "/").replaceAll("/", "-");
  const scanDir = join(repoRoot, "node_modules", ".cache", "nextap-tailwind", app);
  return {
    name: `nextap:tailwind-app-sources${page && `-${page}`}`,
    apply: "build",
    enforce: "pre",
    async buildStart() {
      const { chunks } = await shippedAppCode(appRoot);
      await rm(scanDir, { recursive: true, force: true });
      await mkdir(scanDir, { recursive: true });
      await Promise.all(chunks.map((text, index) => writeFile(join(scanDir, `chunk-${index}.js`), text)));
      await copyFile(join(appRoot, "index.html"), join(scanDir, "index.html"));
    },
    transform(code, id) {
      const [file, query = ""] = id.split("?");
      if (file !== stylesId || query !== page) return null;
      if (!sourceLines.test(code)) throw new Error("components/styles.css no longer starts with the expected Tailwind import");
      const scan = relative(dirname(stylesId), scanDir).replaceAll("\\", "/");
      return { code: code.replace(sourceLines, `@import "tailwindcss" source(none);\n@source "${scan}";`), map: null };
    },
  };
}
