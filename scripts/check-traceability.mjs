import { readFile } from "node:fs/promises";

const trace = await readFile("docs/implementation/TRACEABILITY.md", "utf8");
const requiredStories = ["MIG-01", "MIG-02", "MIG-03", "MIG-04", "MIG-05", "MIG-06", "OPS-01"];
const missing = requiredStories.filter((story) => !trace.includes(story));
if (missing.length) {
  console.error(`Traceability is missing story rows: ${missing.join(", ")}`);
  process.exitCode = 1;
} else {
  console.log(`Traceability contains ${requiredStories.length} required story IDs`);
}
