// Compares the classic guest page captured on the base commit with the same capture on the template branch.
// Usage: node tests/e2e/site-templates-compare.mjs <baseCaptureDir> <branchCaptureDir> [resultJsonPath]
// Each dir is a TPL_CAPTURE_DIR written by site-templates-classic-parity.spec.ts (classic-*.png and slow3g-classic-fcp.json).
// Exit code 1 when any screenshot differs by even one pixel or the slow-3G first paint median moves more than 5 %.
import process from "node:process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decodePng, diffRasters } from "./png-pixels.mjs";

const [baseDir, branchDir, resultPath] = process.argv.slice(2);
if (!baseDir || !branchDir) {
  process.stderr.write("usage: node tests/e2e/site-templates-compare.mjs <baseCaptureDir> <branchCaptureDir> [resultJsonPath]\n");
  process.exit(2);
}

const names = readdirSync(branchDir).filter((name) => /^classic-.*\.png$/.test(name)).sort();
const screenshots = {};
let failed = names.length === 0;
for (const name of names) {
  const basePath = join(baseDir, name);
  if (!existsSync(basePath)) { screenshots[name] = { error: "missing in base capture" }; failed = true; continue; }
  const result = diffRasters(decodePng(readFileSync(basePath)), decodePng(readFileSync(join(branchDir, name))));
  screenshots[name] = result;
  if (result.differing > 0) failed = true;
}

const fcp = {};
const baseFcp = join(baseDir, "slow3g-classic-fcp.json");
const branchFcp = join(branchDir, "slow3g-classic-fcp.json");
if (existsSync(baseFcp) && existsSync(branchFcp)) {
  const base = JSON.parse(readFileSync(baseFcp, "utf8"));
  const branch = JSON.parse(readFileSync(branchFcp, "utf8"));
  for (const lang of ["en", "ar"]) {
    const deltaPercent = Number((((branch[lang] - base[lang]) / base[lang]) * 100).toFixed(2));
    fcp[lang] = { baseMs: base[lang], branchMs: branch[lang], deltaPercent, within5Percent: Math.abs(deltaPercent) <= 5 };
    if (!fcp[lang].within5Percent) failed = true;
  }
} else fcp.note = "slow3g-classic-fcp.json missing in one of the folders; first paint not compared";

const summary = { baseDir, branchDir, screenshots, slow3gFirstContentfulPaint: fcp, pass: !failed };
if (resultPath) writeFileSync(resultPath, JSON.stringify(summary, null, 2));
process.stdout.write(JSON.stringify(summary, null, 2) + "\n");
process.exit(failed ? 1 : 0);
