// Measures prototype public assets and initial staff/owner bundles against reviewed gzip budgets.
import { gzipSync } from "node:zlib";
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import process from "node:process";

const root = process.cwd();
const baselinePath = join(root, "scripts", "bundle-budget.json");
const coverBudget = 35_000;

async function filesBelow(directory) {
  const paths = [];
  for (const entry of await readdir(directory, { withFileTypes: true }).catch((error) => error.code === "ENOENT" ? [] : Promise.reject(error))) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) paths.push(...await filesBelow(path));
    else paths.push(path);
  }
  return paths;
}

async function initialAssets(app) {
  const directory = join(root, "dist", "apps", app);
  const html = await readFile(join(directory, "index.html"), "utf8");
  const script = html.match(/<script[^>]+src=["']([^"']+\.js)["']/)?.[1];
  const style = html.match(/<link[^>]+href=["']([^"']+\.css)["']/)?.[1];
  if (!script || !style) throw new Error(`Initial JavaScript or CSS entry missing in dist/apps/${app}/index.html`);
  return { js: join(directory, script.replace(/^\//, "")), css: join(directory, style.replace(/^\//, "")) };
}

async function profileAssets() {
  const candidates = await filesBelow(join(root, "dist", "profile-assets"));
  const authored = join(root, "workers", "phase1-foundation", "public", "profile-assets", "site");
  const choose = (stem, extension) => candidates.find((path) => new RegExp(`\\b${stem}\\.[a-f0-9]{16}\\.${extension}$`).test(path.replaceAll("\\\\", "/"))) || join(authored, `${stem}.${extension}`);
  return { js: choose("catalog", "js"), css: choose("site", "css") };
}

const profiles = await profileAssets();
const staff = await initialAssets("staff");
const owner = await initialAssets("owner");
const files = { "public-profile-js": profiles.js, "public-profile-css": profiles.css, "staff-initial-js": staff.js, "staff-initial-css": staff.css, "owner-initial-js": owner.js, "owner-initial-css": owner.css };
const sizes = {};
for (const [name, path] of Object.entries(files)) sizes[name] = gzipSync(await readFile(path), { level: 9 }).byteLength;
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
