import { readdir, readFile } from "node:fs/promises";
import { relative, resolve } from "node:path";

const roots = [resolve("workers/phase1-foundation/src"), resolve("scripts")];
const reportOnlyRoots = [
  resolve("workers/phase1-foundation/public/profile-assets"),
  resolve("apps"),
];
const generatedDirectories = new Set(["node_modules", "dist", ".vite", "build"]);
const reviewLimit = 300;
const splitLimit = 500;
const sourceFiles = [];

// Local eval output (git-ignored `run/` bundles under scripts/*-eval) is not source.
const evalOutputDirectories = new Set(["run", "out", "photos"]);

async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && (generatedDirectories.has(entry.name) || evalOutputDirectories.has(entry.name))) continue;
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) await collect(path);
    else if (/\.(?:ts|mjs|cjs)$/.test(path)) sourceFiles.push(path);
  }
}

for (const root of roots) await collect(root);

const reportOnlyFiles = [];
async function collectReportOnly(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && generatedDirectories.has(entry.name)) continue;
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) await collectReportOnly(path);
    else if (/\.(?:js|css|ts|tsx)$/.test(path)) reportOnlyFiles.push(path);
  }
}

for (const root of reportOnlyRoots) await collectReportOnly(root);

const traceability = await readFile("docs/implementation/TRACEABILITY.md", "utf8");
const largeFiles = [];
const reportOnlyLargeFiles = [];
for (const path of sourceFiles) {
  const source = await readFile(path, "utf8");
  const lineCount = source.split("\n").length;
  if (lineCount > splitLimit) throw new Error(`${relative(process.cwd(), path)} exceeds ${splitLimit} lines`);
  if (lineCount > reviewLimit) largeFiles.push({ path: relative(process.cwd(), path), lineCount });
}

for (const path of reportOnlyFiles) {
  const source = await readFile(path, "utf8");
  const lineCount = source.split("\n").length;
  if (lineCount > reviewLimit) reportOnlyLargeFiles.push({ path: relative(process.cwd(), path), lineCount });
}

// A review entry may give the path with either separator, so the check reads the same on Windows and on Linux CI.
const reviewedPaths = traceability.replaceAll("\\", "/");
for (const { path } of largeFiles) {
  if (!reviewedPaths.includes(path.replaceAll("\\", "/"))) throw new Error(`Large-file review entry missing for ${path}`);
}
console.log(JSON.stringify({ reviewedFilesOver300Lines: [...largeFiles, ...reportOnlyLargeFiles] }, null, 2));
