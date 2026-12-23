// Release gate for D1 migrations (docs/REBUILD_EXECUTION_PLAN.md, "Release, promotion and rollback").
// Fails when two migrations share a number, a number is skipped, a file is not NNNN_name.sql, or, given the commit the
// branch was at before (--since <sha>), when a migration that already ran is changed, renamed or deleted, or a new one
// does not come after every earlier number. D1 never re-runs a changed migration, so an edit would silently not apply.
//   node scripts/release/check-migrations.mjs [--since <sha>]
import { readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";

const DIR = "infra/cloudflare/d1/migrations";
const problems = [];
const numberOf = (file) => Number(file.slice(0, 4));
const files = readdirSync(DIR).filter((file) => file.endsWith(".sql")).sort();
for (const file of files) if (!/^\d{4}_[a-z0-9_]+\.sql$/.test(file)) problems.push(`${file}: name must be NNNN_lowercase_name.sql`);
const numbers = files.map(numberOf);
numbers.forEach((number, index) => {
  if (index > 0 && number === numbers[index - 1]) problems.push(`two migrations use number ${String(number).padStart(4, "0")}`);
  else if (number !== index + 1 && !problems.length) problems.push(`numbers must run 0001, 0002, ... without gaps; found ${files[index]} at place ${index + 1}`);
});

const sinceIndex = process.argv.indexOf("--since");
const since = sinceIndex > 0 ? process.argv[sinceIndex + 1] : "";
if (since && !/^0+$/.test(since)) {
  let known = true;
  try { execFileSync("git", ["cat-file", "-e", `${since}^{commit}`], { stdio: "ignore" }); } catch { known = false; }
  if (!known) console.log(`check-migrations: commit ${since.slice(0, 12)} not in this checkout; only the number rules were checked`);
  else {
    const changes = execFileSync("git", ["diff", "--name-status", "--no-renames", since, "HEAD", "--", DIR], { encoding: "utf8" })
      .split("\n").filter(Boolean).map((line) => line.split("\t")).filter(([, path]) => path.endsWith(".sql"));
    const before = execFileSync("git", ["ls-tree", "--name-only", since, `${DIR}/`], { encoding: "utf8" })
      .split("\n").filter((path) => path.endsWith(".sql")).map((path) => path.split("/").pop());
    const highest = Math.max(0, ...before.map(numberOf));
    for (const [status, path] of changes) {
      const file = path.split("/").pop();
      if (status !== "A") problems.push(`${file}: a migration that already ran was ${status === "D" ? "deleted" : "changed"}; add a new migration instead`);
      else if (numberOf(file) <= highest) problems.push(`${file}: new migrations must come after ${String(highest).padStart(4, "0")}`);
    }
  }
}
if (problems.length) {
  for (const problem of problems) console.error(`::error::${problem}`);
  process.exit(1);
}
console.log(`check-migrations: ${files.length} migrations in order${since ? `, nothing that already ran was changed since ${since.slice(0, 12)}` : ""}`);
