import { readFile, readdir } from "node:fs/promises";
import { resolve, relative } from "node:path";

const sourceRoot = resolve("workers/phase1-foundation/src");
const files = [];
async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) await collect(path);
    else if (path.endsWith(".ts")) files.push(path);
  }
}
await collect(sourceRoot);

const violations = [];
for (const file of files) {
  const source = await readFile(file, "utf8");
  if (/from\s+["'](?:@supabase\/|supabase)/.test(source)) violations.push(`${relative(process.cwd(), file)} imports Supabase`);
  if (/\b(?:CREATE|UPDATE|DELETE|INSERT)\s+(?:TRIGGER|PROCEDURE)\b/i.test(source)) {
    violations.push(`${relative(process.cwd(), file)} embeds a business trigger/procedure`);
  }
}
if (violations.length) {
  console.error(violations.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Architecture checks passed for ${files.length} Worker modules`);
}
