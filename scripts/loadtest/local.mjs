// The whole load test on this machine, in one command: builds a fresh copy under `wrangler dev`, drives it, writes the
// report and stops. Contacts nothing outside this machine. Ends with one PASS or FAIL line (exit code 0 or 1).
//   node scripts/loadtest/local.mjs              3 cafes, about 60 orders
//   node scripts/loadtest/local.mjs --drop       the same, with one order's pushes and socket messages thrown away by the
//                                                driver: passes only when the report names that order as missing
//   node scripts/loadtest/local.mjs --smoke      a few orders, to see that the code runs
import { setupLocal } from "./setup.mjs";
import { drive } from "./driver.mjs";
import { writeReport } from "./report.mjs";
import { reportDir, settings } from "./config.mjs";

const drop = process.argv.includes("--drop");
const s = settings(process.argv.includes("--smoke") ? "smoke" : "local", { ...process.env, ...(drop ? { LT_DROP_NTH: "5" } : {}) });
const { state, stop } = await setupLocal(s);
let report;
try { report = await drive(state, s); } finally { stop(); }
console.log(await writeReport(report));
const t = report.total;
const clean = !report.aborted && !Object.keys(t.failures).length && !t.missingScreen && !t.missingPush && !t.duplicateScreen && !t.duplicatePush && !t.wrong
  && !t.notConfirmed && !t.guestNotTold && t.accepted > 0;
const caught = report.dropped.length === 1 && report.bad.length === 1 && report.bad[0].id === report.dropped[0]
  && report.bad[0].kinds.includes("missing_screen") && report.bad[0].kinds.includes("missing_push");
const pass = drop ? caught : clean;
console.log(`Report: ${reportDir}`);
console.log(drop ? `${pass ? "PASS" : "FAIL"}: dropped order ${report.dropped[0] ?? "(none)"} ${pass ? "is" : "is NOT"} the one the report names as missing`
  : `${pass ? "PASS" : "FAIL"}: ${t.accepted} accepted, ${t.missingScreen + t.missingPush} missing, ${t.duplicateScreen + t.duplicatePush} duplicated, ${t.wrong} wrong, ${Object.keys(t.failures).length} kinds of failure, ${t.notConfirmed} not confirmed, ${t.guestNotTold} guests not told`);
process.exit(pass ? 0 : 1);
