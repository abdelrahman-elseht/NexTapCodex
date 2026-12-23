import { readFile } from "node:fs/promises";

const stories = await readFile("docs/specs/USER_ADMIN_STORIES.md", "utf8");
const traceability = await readFile("docs/implementation/TRACEABILITY.md", "utf8");
const storyIds = [...stories.matchAll(/^### ((?:MKT|PUB|AUTH|ADM-BIZ|ADM-CARD|STATE|MIG|OPS)-\d+)/gm)]
  .map((match) => match[1]);
const missing = storyIds.filter((storyId) => !traceability.includes(storyId));
if (missing.length) {
  console.error(`Traceability is missing story IDs: ${missing.join(", ")}`);
  process.exitCode = 1;
} else {
  console.log(`Traceability includes all ${storyIds.length} user/admin/migration story IDs`);
}
