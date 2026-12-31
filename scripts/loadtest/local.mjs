// The whole load test on this machine, in one command: builds a fresh copy under `wrangler dev`, drives it, writes the
// report and stops. Contacts nothing outside this machine. Ends with one PASS or FAIL line (exit code 0 or 1).
//   node scripts/loadtest/local.mjs              3 cafes, about 60 orders
//   node scripts/loadtest/local.mjs --drop       the same, with one order's pushes and socket messages thrown away by the
//                                                driver: passes only when the report names that order as missing
//   node scripts/loadtest/local.mjs --smoke      a few orders, to see that the code runs
//   ... --away                           the biggest cafe's screen loses its connection while orders are sent and comes back:
//                                                passes only when all of them arrive, some by catch-up, none twice
//   ... --away --no-catch-up             the same with catch-up off: passes only when the report gives orders as missing
//   ... --drivers 2                              the load split over 2 driver processes, their results merged
//   ... --pages                                  also 3 real cashier pages in Chromium (screens.mjs), with their Late check
//   ... --pages-drop                             the pages never get one order: passes only when its card is reported missing
//   ... --fake-connect                           every 10th order goes to a closed port: passes only when the step says
//                                                INCONCLUSIVE: TEST MACHINE NETWORK and no limit is named
//   ... --fake-throw                             one order's order book call and one tap's D1 read in the object throw:
//                                                passes only when the report gives both with their text
//   ... --fake-503                               every 10th order is answered 503: passes only when the step says limit
import { spawn } from "node:child_process";
import { setupLocal } from "./setup.mjs";
import { drive } from "./driver.mjs";
import { merge, NETWORK, readParts } from "./merge.mjs";
import { writeReport } from "./report.mjs";
import { reportDir, settings } from "./config.mjs";

const has = (flag) => process.argv.includes(flag);
const after = (flag) => has(flag) ? process.argv[process.argv.indexOf(flag) + 1] : undefined;
const drop = has("--drop"), pagesDrop = has("--pages-drop"), pages = pagesDrop || has("--pages");
const away = has("--away"), noCatchUp = has("--no-catch-up");
const fake = has("--fake-connect") ? "connect:10" : has("--fake-503") ? "503:10" : null;
const thrown = has("--fake-throw");
const env = { ...(away ? { LT_STEPS: "2:30", LT_AWAY: "3:24", LT_CANCEL_SHARE: "0" } : {}), ...(noCatchUp ? { LT_CATCHUP: "0" } : {}), ...(thrown ? { LT_FAKE_THROW: "ORDER_BOOK.guard:3,object:DB.first:2" } : {}), ...(pages ? { LT_PAGES: "3" } : {}), ...process.env, ...(drop ? { LT_DROP_NTH: "5" } : {}), ...(pagesDrop ? { LT_PAGE_DROP_NTH: "3" } : {}),
  ...(after("--drivers") ? { LT_DRIVERS: after("--drivers") } : {}), ...(fake ? { LT_FAKE: fake } : {}) };
const s = settings(has("--smoke") || away ? "smoke" : "local", env);
const { state, stop, secret } = await setupLocal(s);
let report;
try {
  if (s.drivers === 1) await drive(state, s);
  else {
    // one process for each driver, as the hosted run has one machine for each; they rebuild the world from the run's secret
    const startAt = Date.now() + (s.warmupS + (pages ? 40 : 20)) * 1000;
    const codes = await Promise.all(Array.from({ length: s.drivers }, (_, d) => new Promise((done) => {
      const child = spawn(process.execPath, [new URL("./local-driver.mjs", import.meta.url).pathname], { stdio: "inherit",
        env: { ...env, LT_PROFILE: s.profile, LT_DRIVER: String(d), LT_RUN_SECRET: secret, LT_START_AT: String(startAt) } });
      child.on("exit", done);
    })));
    if (codes.some(Boolean)) console.log(`a driver process failed: exit codes ${codes.join(" ")}`);
  }
  report = await merge(await readParts(), s);
} finally { stop(); }
console.log(await writeReport(report));
const t = report.total;
const clean = !report.invalid.length && !report.inconclusive.length && !Object.keys(t.failures).length && !Object.keys(t.noConnection).length
  && !t.missingScreen && !t.missingScreenOffline && !t.missingPush && !t.duplicateScreen && !t.duplicatePush && !t.wrong && !t.notConfirmed && !t.guestNotTold && t.accepted > 0;
const caught = report.dropped.length === 1 && report.bad.length === 1 && report.bad[0].id === report.dropped[0]
  && report.bad[0].kinds.includes("missing_screen") && report.bad[0].kinds.includes("missing_push");
const p = report.pages;
const lost = p ? ["missing", "noCardWithNewOpen", "duplicates", "cameBack", "wrong"].reduce((sum, key) => sum + p[key].length, 0) : 0;
const pageCaught = p?.droppedOnPurpose?.length === 1 && p.missing.length === 1 && p.missing[0] === p.droppedOnPurpose[0];
const step = report.phases.find((one) => one.kind === "step");
const judged = !report.invalid.length && (fake?.startsWith("connect") ? step?.verdict === NETWORK && !report.limit.step : step?.verdict === "limit" && report.limit.step === step.name);
const said = (test) => report.why.errors.find((one) => one.text.includes("faked binding throw") && test(one));
const byOrder = said((one) => one.op === "order" && one.text.startsWith("ORDER_BOOK.guard")), byTap = said((one) => one.text.startsWith("object: DB.first"));
const lostOnly = report.lost.length > 0 && !t.duplicateScreen && !t.wrong;
const awayOk = noCatchUp ? lostOnly : clean && t.arrived.asked > 0;
const pass = away ? awayOk : thrown ? Boolean(byOrder && byTap && !report.invalid.length) : fake ? judged : pagesDrop ? pageCaught : drop ? caught : clean && !lost && (!pages || p?.orders > 0);
console.log(`Report: ${reportDir}`);
if (report.invalid.length) console.log(`NOT A VALID RESULT: ${report.invalid.join("; ")}`);
if (p) console.log(`Pages: ${p.orders} orders, ${p.missing.length} missing, ${p.duplicates.length} doubled, ${p.cameBack.length} came back, ${p.wrong.length} wrong, ${p.ringNotTriggered.length} did not ring, ${p.noNotification.length} without a notification, most open cards ${p.mostOpenCards.join("/")}`);
if (away) console.log(`${pass ? "PASS" : "FAIL"}: screen away, catch-up ${noCatchUp ? "OFF" : "on"}: ${t.accepted} accepted, ${t.arrived.ring.n ?? 0} by ring, ${t.arrived.catchUp.n ?? 0} by catch-up (${t.arrived.asked} asked for), ${report.lost.length} missing at a connected screen, ${t.duplicateScreen} duplicated, ${t.wrong} wrong, ${t.notConfirmed} not confirmed`);
else if (thrown) console.log(`${pass ? "PASS" : "FAIL"}: faked throws in the report: order: "${byOrder?.text ?? "(missing)"}"; ${byTap?.op ?? "tap"}: "${byTap?.text ?? "(missing)"}"`);
else if (fake) console.log(`${pass ? "PASS" : "FAIL"}: with ${fake} faked, ${step?.name} says "${step?.verdict}: ${step?.why ?? ""}" and the limit is ${report.limit.step ?? "none"}`);
else if (pagesDrop) console.log(`${pass ? "PASS" : "FAIL"}: the card of order ${p?.droppedOnPurpose?.[0] ?? "(none)"} ${pass ? "is" : "is NOT"} the one the report names as never shown`);
else console.log(drop ? `${pass ? "PASS" : "FAIL"}: dropped order ${report.dropped[0] ?? "(none)"} ${pass ? "is" : "is NOT"} the one the report names as missing`
  : `${pass ? "PASS" : "FAIL"}: ${t.accepted} accepted, ${t.missingScreen + t.missingScreenOffline + t.missingPush} missing, ${t.duplicateScreen + t.duplicatePush} duplicated, ${t.wrong} wrong, ${Object.keys(t.failures).length} kinds of failure, ${Object.keys(t.noConnection).length} kinds of connect failure, ${t.notConfirmed} not confirmed, ${t.guestNotTold} guests not told`);
process.exit(pass ? 0 : 1);
