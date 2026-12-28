// Throwaway: runs the repository gates on GitHub's machine for this check branch only. Never merged.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
const out = process.env.NEXTAP_EVIDENCE_DIR ?? "/tmp/gates";
const gates = ["check:types", "check:lint", "check:architecture", "check:docs", "check:file-budget", "check:encoding", "check:stories", "check:customer-view"];
it.each(gates)("%s", (gate) => {
  const run = spawnSync("npm", ["run", gate], { encoding: "utf8", maxBuffer: 1 << 28 });
  const text = `${run.stdout}\n${run.stderr}`;
  mkdirSync(out, { recursive: true });
  const kept = gate === "check:customer-view" ? text.split("\n").filter((l) => /windows\.js|site-rtl|FAIL|PASS|fail|budget \d/.test(l)).join("\n") : text.slice(-1500);
  writeFileSync(`${out}/${gate.replace(":", "-")}.txt`, `exit ${run.status}\n${kept}`);
  expect(run.status, text.slice(-3000)).toBe(0);
}, 900_000);
