// Downloads the fair set's photos (sources.json: Pexels photos, free licence) into ./photos, git-ignored. Usage: node scripts/photo-eval/fetch.mjs
// The photos are never committed. Files already present are kept.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const folder = join(here, "photos");
mkdirSync(folder, { recursive: true });
let fetched = 0, failed = 0;
for (const entry of JSON.parse(readFileSync(join(here, "sources.json"), "utf8"))) {
  const target = join(folder, entry.file);
  if (existsSync(target)) continue;
  const response = await fetch(`https://images.pexels.com/photos/${entry.pexels_id}/pexels-photo-${entry.pexels_id}.jpeg?auto=compress&cs=tinysrgb&w=1200`).catch(() => null);
  if (!response?.ok) { failed++; console.error(`${entry.file}: ${response?.status ?? "no answer"}`); continue; }
  writeFileSync(target, Buffer.from(await response.arrayBuffer()));
  fetched++;
}
console.log(`photos folder: ${folder}; fetched ${fetched}, failed ${failed}`);
process.exitCode = failed ? 1 : 0;
