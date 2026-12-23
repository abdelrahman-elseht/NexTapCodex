// Owns the asset folder the local demo (npm run dev:staff) serves: a copy of workers/phase1-foundation/public with the
// customer page's site JS and CSS minified (build-site-assets.mjs) and its first-view scripts joined into one file,
// profile-assets/site/first-view.js, so a phone on a slow line makes one request for them instead of nine.
// The demo page asks for that file when the Worker runs with SITE_SCRIPT_BUNDLE=true (render-site-page.ts); the order is
// read from render-site-page.ts (headScripts, then customerFirstViewScripts), so the two cannot drift.
// Excludes production: the static export keeps its own build (export-local-publication.mjs).
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { watch } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";
import { buildSiteAssets, minifySiteFile, siteScriptTarget } from "./build-site-assets.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const publicRoot = join(root, "workers/phase1-foundation/public");
const renderSource = join(root, "workers/phase1-foundation/src/profile-ui/site/render-site-page.ts");
export const defaultDemoPublicRoot = join(root, ".wrangler/demo-public");

async function firstViewNames() {
  const source = await readFile(renderSource, "utf8");
  const list = (name) => {
    const match = source.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`));
    if (!match) throw new Error(`build-demo-public: ${name} not found in render-site-page.ts`);
    return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  };
  const names = [...list("headScripts"), ...list("customerFirstViewScripts")];
  if (names.some((name) => name.startsWith("/"))) throw new Error("build-demo-public: a first-view script outside the site folder");
  return names;
}

// Each part keeps its own failure to itself, as separate script tags did: an error in one is reported and the rest still run.
// Top-level declarations stay global (none of these files share a name; flow-number's are only its own).
async function writeFirstViewBundle(outputRoot) {
  const parts = [];
  for (const name of await firstViewNames()) {
    const code = await readFile(join(publicRoot, "profile-assets/site", `${name}.js`), "utf8");
    parts.push(`/* ${name}.js */\ntry {\n${code}\n} catch (error) { setTimeout(() => { throw error; }); }`);
  }
  const bundle = transformSync(parts.join("\n"), { loader: "js", minify: true, target: siteScriptTarget }).code;
  await writeFile(join(outputRoot, "profile-assets/site/first-view.js"), bundle);
  return bundle.length;
}

export async function buildDemoPublic({ outputRoot = defaultDemoPublicRoot } = {}) {
  await rm(outputRoot, { recursive: true, force: true });
  await cp(publicRoot, outputRoot, { recursive: true });
  const report = await buildSiteAssets({ sourceRoot: join(publicRoot, "profile-assets"), outputRoot: join(outputRoot, "profile-assets") });
  const bundleBytes = await writeFirstViewBundle(outputRoot);
  return { report, bundleBytes };
}

// Keeps the copy current while the demo runs: a changed file is copied (and minified when it is site JS or CSS) on its own,
// so the folder Wrangler serves is never emptied mid run.
export function watchDemoPublic({ outputRoot = defaultDemoPublicRoot } = {}) {
  const pending = new Set();
  let timer = 0;
  const flush = async () => {
    const files = [...pending];
    pending.clear();
    let bundle = false;
    for (const file of files) {
      const from = join(publicRoot, file);
      const to = join(outputRoot, file);
      try {
        const bytes = await readFile(from);
        await mkdir(dirname(to), { recursive: true });
        const site = file.split(sep).join("/").match(/^profile-assets\/(site\/.+\.(?:js|css))$/);
        const vendor = site && site[1].startsWith("site/assets/vendor/");
        await writeFile(to, site && !vendor ? minifySiteFile(site[1], bytes) : bytes);
        if (site && site[1].endsWith(".js")) bundle = true;
      } catch (error) {
        if (error && error.code === "ENOENT") await rm(to, { force: true });
        else if (error && error.code !== "EISDIR") process.stderr.write(`demo assets: ${file}: ${error.message}\n`);
      }
    }
    if (bundle) await writeFirstViewBundle(outputRoot).catch((error) => process.stderr.write(`demo assets: first-view.js: ${error.message}\n`));
  };
  return watch(publicRoot, { recursive: true }, (_event, file) => {
    if (!file) return;
    pending.add(relative(publicRoot, join(publicRoot, file)));
    clearTimeout(timer);
    timer = setTimeout(flush, 200);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outputRoot = resolve(process.argv[2] ?? defaultDemoPublicRoot);
  const { report, bundleBytes } = await buildDemoPublic({ outputRoot });
  const before = report.reduce((sum, file) => sum + file.sourceBytes, 0);
  const after = report.reduce((sum, file) => sum + file.minifiedBytes, 0);
  process.stdout.write(`site JS/CSS ${before} -> ${after} bytes; first-view.js ${bundleBytes} bytes\noutput: ${outputRoot}\n`);
}
