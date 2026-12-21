// Why a photo was not placed by the fresh-design test (fresh.mjs). Reads a saved run; makes no model call and costs nothing.
// Usage: node scripts/photo-eval/fresh-why.mjs <fresh-run.json> [bar] [lead]   (defaults 0.85 0.3, the bar fixed before the held-out run)
// Prints one line per exact or loose photo that was not placed: the right item, look 1's and look 2's top two with scores, and every rule it failed.
import { readFileSync } from "node:fs";

const [file, barText = "0.85", leadText = "0.3"] = process.argv.slice(2);
const bar = Number(barText), lead = Number(leadText);
const { rows } = JSON.parse(readFileSync(file, "utf8"));
const fmt = (r) => r ? `${r.optionId} ${r.confidence.toFixed(2)}` : "-";
const groups = {};
let placed = 0;
for (const row of rows.filter((r) => r.quality !== "decoy")) {
  if (row.error) { (groups.error ??= []).push(row.file); console.log(`${row.file} ${row.section}: error ${row.error}`); continue; }
  const [a1, a2] = row.look1, [b1, b2] = row.look2, ok = (name) => row.accept.includes(name);
  const fails = [];
  if (row.fit < 0.8) fails.push(`section ${row.fit.toFixed(2)}`);
  if (row.listed < 0.7) fails.push(`listed ${row.listed.toFixed(2)}`);
  if (!a1 || !b1 || a1.optionId !== b1.optionId) fails.push("looks disagree");
  if (b1 && b1.confidence < bar) fails.push(`score ${b1.confidence.toFixed(2)} < ${bar}`);
  if (b1 && b1.confidence - (b2?.confidence ?? 0) < lead) fails.push(`lead ${(b1.confidence - (b2?.confidence ?? 0)).toFixed(2)} < ${lead}`);
  if (!fails.length) { placed++; continue; }
  // the cause group: the top answer is wrong; or it is right but a rule held it back
  const cause = !b1 || !ok(b1.optionId) ? (row.look2.some((r) => ok(r.optionId)) ? "wrong item first, right one in the list" : "right item not in look 2")
    : fails.some((f) => f.startsWith("section") || f.startsWith("listed")) ? "right first, held by section/listed" : "right first, under the bar";
  (groups[cause] ??= []).push(row.file);
  console.log(`${row.file} ${row.section} [${row.quality}] right=${row.item} | look1 ${fmt(a1)} / ${fmt(a2)} | look2 ${fmt(b1)} / ${fmt(b2)} | section ${row.fit.toFixed(2)} listed ${row.listed.toFixed(2)} | ${fails.join(", ")} | ${cause}`);
}
console.log(`\nplaced at ${bar}/${lead}: ${placed}`);
for (const [cause, files] of Object.entries(groups)) console.log(`${cause}: ${files.length} (${files.join(" ")})`);
