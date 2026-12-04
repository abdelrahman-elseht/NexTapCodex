import { readdir, readFile } from "node:fs/promises";
import { relative, resolve } from "node:path";

const roots = [resolve("workers/phase1-foundation/src"), resolve("scripts")];
const reviewLimit = 300;
const splitLimit = 500;
const sourceFiles = [];

async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) await collect(path);
    else if (/\.(?:ts|mjs|cjs)$/.test(path)) sourceFiles.push(path);
  }
}

for (const root of roots) await collect(root);

const traceability = await readFile("docs/implementation/TRACEABILITY.md", "utf8");
const largeFiles = [];
for (const path of sourceFiles) {
  const source = await readFile(path, "utf8");
  const lineCount = source.split("\n").length;
  if (lineCount > splitLimit) throw new Error(`${relative(process.cwd(), path)} exceeds ${splitLimit} lines`);
  if (lineCount > reviewLimit) largeFiles.push({ path: relative(process.cwd(), path), lineCount });
}

for (const { path } of largeFiles) {
  if (!traceability.includes(path)) throw new Error(`Large-file review entry missing for ${path}`);
}
console.log(JSON.stringify({ reviewedFilesOver300Lines: largeFiles }, null, 2));
