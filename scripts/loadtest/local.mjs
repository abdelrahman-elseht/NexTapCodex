// The whole load test on this machine, in one command: builds a fresh copy under `wrangler dev`, drives it, writes the
// report and stops. Contacts nothing outside this machine. Ends with one PASS or FAIL line (exit code 0 or 1).
//   node scripts/loadtest/local.mjs              3 cafes, about 60 orders
//   node scripts/loadtest/local.mjs --drop       the same, with one order's pushes and socket messages thrown away by the
//                                                driver: passes only when the report names that order as missing
//   node scripts/loadtest/local.mjs --smoke      a few orders, to see that the code runs
//   ... --pages                                  also 3 real cashier pages in Chromium (screens.mjs), with their Late check
//   ... --pages-drop                             the pages never get one order: passes only when its card is reported missing
import { setupLocal } from "./setup.mjs";
import { drive } from "./driver.mjs";
import { writeReport } from "./report.mjs";
import { reportDir, settings } from "./config.mjs";

const drop = process.argv.includes("--drop");
const pagesDrop = process.argv.includes("--pages-drop"), pages = pagesDrop || process.argv.includes("--pages");
const s = settings(process.argv.includes("--smoke") ? "smoke" : "local",
  { ...(pages ? { LT_PAGES: "3" } : {}), ...process.env, ...(drop ? { LT_DROP_NTH: "5" } : {}), ...(pagesDrop ? { LT_PAGE_DROP_NTH: "3" } : {}) });
const { state, stop } = await setupLocal(s);
let report;
try { report = await drive(state, s); } finally { stop(); }
console.log(await writeReport(report));
const t = report.total;
const clean = !report.aborted && !Object.keys(t.failures).length && !t.missingScreen && !t.missingPush && !t.duplicateScreen && !t.duplicatePush && !t.wrong
  && !t.notConfirmed && !t.guestNotTold && t.accepted > 0;
const caught = report.dropped.length === 1 && report.bad.length === 1 && report.bad[0].id === report.dropped[0]
  && report.bad[0].kinds.includes("missing_screen") && report.bad[0].kinds.includes("missing_push");
const p = report.pages;
const lost = p ? ["missing", "duplicates", "cameBack", "wrong"].reduce((sum, key) => sum + p[key].length, 0) : 0;
const pageCaught = p?.droppedOnPurpose?.length === 1 && p.missing.length === 1 && p.missing[0] === p.droppedOnPurpose[0];
const pass = pagesDrop ? pageCaught : drop ? caught : clean && !lost && (!pages || p?.orders > 0);
console.log(`Report: ${reportDir}`);
if (p) console.log(`Pages: ${p.orders} orders, ${p.missing.length} missing, ${p.duplicates.length} doubled, ${p.cameBack.length} came back, ${p.wrong.length} wrong, ${p.ringNotTriggered.length} did not ring, ${p.noNotification.length} without a notification, most open cards ${p.mostOpenCards.join("/")}`);
if (pagesDrop) console.log(`${pass ? "PASS" : "FAIL"}: the card of order ${p?.droppedOnPurpose?.[0] ?? "(none)"} ${pass ? "is" : "is NOT"} the one the report names as never shown`);
else console.log(drop ? `${pass ? "PASS" : "FAIL"}: dropped order ${report.dropped[0] ?? "(none)"} ${pass ? "is" : "is NOT"} the one the report names as missing`
  : `${pass ? "PASS" : "FAIL"}: ${t.accepted} accepted, ${t.missingScreen + t.missingPush} missing, ${t.duplicateScreen + t.duplicatePush} duplicated, ${t.wrong} wrong, ${Object.keys(t.failures).length} kinds of failure, ${t.notConfirmed} not confirmed, ${t.guestNotTold} guests not told`);
process.exit(pass ? 0 : 1);
