// Owns the minified build of the customer-page assets: copies workers/phase1-foundation/public/profile-assets into an
// output folder and minifies its site JS and CSS there, so the source stays readable. Scripts stay classic (no bundling,
// no module format change). Vendor files under site/assets/vendor are already minified and copied as-is.
// Excludes fingerprinting and page HTML (export-local-publication.mjs) and Brotli budgeting (check-customer-view.mjs).
// Run via `npm run build:site-assets`; the static export calls buildSiteAssets into a temporary folder.
import { cp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { brotliCompressSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const profileAssetsRoot = join(root, "workers/phase1-foundation/public/profile-assets");
const defaultOutputRoot = join(root, "dist/profile-assets");
const vendorPrefix = "site/assets/vendor/";

// The syntax level customer-page scripts are minified to. es2020 keeps ?. and ?? as written (es2019 rewrote each into a
// longer expression: about 1 kB more Brotli across the site scripts, Dec 12, owner OK). Every browser that runs
// es2020 syntax (iOS Safari 13.4+, Chrome 80+) is older than what site.css already needs (:has and dvh, iOS 15.4).
// The static export (export-local-publication.mjs) and the demo's first-view file (build-demo-public.mjs) use it too.
export const siteScriptTarget = "es2020";

// Arabic words as letters or as \u escapes, whichever is smaller once compressed: about 1.3 kB less Brotli across the site scripts (Dec 28).
// Every copy is served as text/javascript with charset=utf-8 (publication-site-assets.ts, public-static-host.ts), on pages that are UTF-8 themselves.
// Synchronous so the budget check can measure minified bytes in memory.
// CSS goes through esbuild too, not lightningcss: lightningcss rewrote translate3d(-50%, 0, 0) to translate(-50%) and
// dropped -webkit-backdrop-filter, and those are iOS Safari fixes (the offer text vanished during a swipe, Dec 11).
// check-customer-view.mjs (minify-keeps-ios-fixes) fails if the minified CSS loses either again.
export function minifySiteFile(source, bytes) {
  const loader = source.endsWith(".js") ? "js" : "css";
  const minified = (more) => Buffer.from(transformSync(bytes.toString("utf8"), { loader, minify: true, ...more }).code, "utf8");
  if (loader === "css") return minified({});
  const [escaped, letters] = ["ascii", "utf8"].map((charset) => minified({ target: siteScriptTarget, charset }));
  return escaped.equals(letters) || brotliCompressSync(escaped).length <= brotliCompressSync(letters).length ? escaped : letters;
}

async function siteCodeSources(sourceRoot, directory = "site") {
  const sources = [];
  for (const entry of await readdir(join(sourceRoot, directory), { withFileTypes: true })) {
    const source = `${directory}/${entry.name}`;
    if (entry.isDirectory()) {
      if (`${source}/` !== vendorPrefix) sources.push(...await siteCodeSources(sourceRoot, source));
    } else if (/\.(?:css|js)$/.test(entry.name)) {
      sources.push(source);
    }
  }
  return sources;
}

// Returns one entry per minified file with its source and output sizes.
export async function buildSiteAssets({ sourceRoot = profileAssetsRoot, outputRoot = defaultOutputRoot } = {}) {
  await rm(outputRoot, { recursive: true, force: true });
  await cp(sourceRoot, outputRoot, { recursive: true });
  const report = [];
  for (const source of await siteCodeSources(sourceRoot)) {
    const original = await readFile(join(sourceRoot, source));
    const minified = minifySiteFile(source, original);
    await writeFile(join(outputRoot, source), minified);
    report.push({ source, sourceBytes: original.length, minifiedBytes: minified.length });
  }
  // Keep overlay readiness on its own cacheable stylesheet. The base sheet remains responsible for
  // geometry, so loading this layer after first paint cannot move the customer page.
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outputRoot = resolve(process.argv[2] ?? defaultOutputRoot);
  const report = await buildSiteAssets({ outputRoot });
  for (const { source, sourceBytes, minifiedBytes } of report) {
    process.stdout.write(`${source}\t${sourceBytes}\t${minifiedBytes}\n`);
  }
  process.stdout.write(`output: ${outputRoot}\n`);
}
