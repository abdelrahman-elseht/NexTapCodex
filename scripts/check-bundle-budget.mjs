// Measures the initial staff/owner bundles against reviewed gzip budgets, and the synthetic cover against the PRD limit.
// The customer page's site JS and CSS are not measured here: check-customer-view.mjs (size-budget, part of check:all)
// gives every site file its own minified Brotli budget. This check used to measure catalog.js alone, and from the
// unminified source whenever dist/profile-assets was missing, against a Dec 9 baseline from before catalog.js moved off
// the first view (Dec 12: it read 25 kB gzip where customers download about 12 kB Brotli).
import { gzipSync } from "node:zlib";
import { readFile, stat, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import process from "node:process";

const root = process.cwd();
const baselinePath = join(root, "scripts", "bundle-budget.json");
const coverBudget = 35_000;

async function initialAssets(app) {
  const directory = join(root, "dist", "apps", app);
  const html = await readFile(join(directory, "index.html"), "utf8");
  const script = html.match(/<script[^>]+src=["']([^"']+\.js)["']/)?.[1];
  const style = html.match(/<link[^>]+href=["']([^"']+\.css)["']/)?.[1];
  if (!script || !style) throw new Error(`Initial JavaScript or CSS entry missing in dist/apps/${app}/index.html`);
  // the owner app's first JavaScript comes in two files, as the report page (apps/owner/report/) shares one of them
  const shared = [...html.matchAll(/<link[^>]+rel=["']modulepreload["'][^>]+href=["']([^"']+\.js)["']/g)].map((match) => join(directory, match[1].replace(/^\//, "")));
  return { shared, js: join(directory, script.replace(/^\//, "")), css: join(directory, style.replace(/^\//, "")) };
}

const staff = await initialAssets("staff");
const owner = await initialAssets("owner");
const files = { "staff-initial-js": staff.js, "staff-initial-css": staff.css, "owner-initial-js": owner.js, "owner-initial-css": owner.css };
const sizes = {};
const gzipped = async (path) => gzipSync(await readFile(path), { level: 9 }).byteLength;
for (const [name, path] of Object.entries(files)) sizes[name] = await gzipped(path);
for (const [name, app] of [["staff-initial-js", staff], ["owner-initial-js", owner]]) for (const path of app.shared) sizes[name] += await gzipped(path);
const coverPath = join(root, "tests", "fixtures", "phase2", "optimized-cover-budget.webp");
if (!coverPath) throw new Error("Synthetic cover fixture not found");
const coverBytes = (await stat(coverPath)).size;
if (process.argv.includes("--write-baseline")) await writeFile(baselinePath, `${JSON.stringify({ gzipBytes: sizes }, null, 2)}\n`);
else {
  const baseline = JSON.parse(await readFile(baselinePath, "utf8"));
  for (const [name, size] of Object.entries(sizes)) if (!Number.isFinite(baseline.gzipBytes[name]) || size > baseline.gzipBytes[name] * 1.1) throw new Error(`${name} is ${size} gzip bytes; baseline ${baseline.gzipBytes[name]} (limit +10%)`);
}
for (const [name, size] of Object.entries(sizes)) process.stdout.write(`${name}: ${size} gzip bytes (${relative(root, files[name])})\n`);
process.stdout.write(`synthetic cover: ${coverBytes} bytes (${relative(root, coverPath)}); PRD budget ${coverBudget} bytes ${coverBytes <= coverBudget ? "PASS" : "FAIL"}\n`);
if (coverBytes > coverBudget) process.exitCode = 1;
