// An independent count of the run from the raw orders file alone (orders.jsonl or .gz), printed to the job log, so it can
// be checked without the artifact. It shares no counting code with the report; report.json is read only afterwards, to say
// where the two differ.
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";

const dir = process.argv[2] ?? join(import.meta.dirname, "../../.wrangler/loadtest/report");
const file = [join(dir, "orders.jsonl.gz"), join(dir, "orders.jsonl")].find(existsSync);
if (!file) { console.log(`recount: no raw orders file in ${dir}`); process.exit(0); }
const raw = readFileSync(file);
const orders = (file.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
const LIMITS = [2, 5, 10, 30];
const accepted = orders.filter((o) => o.accepted !== null);
// a cancelled order that never reached the screen is not a loss there; a screen that could not reconnect is counted apart
const offline = (o) => !o.cancelled && o.screen === null && o.screenOffline;
const missing = (o) => !o.cancelled && ((o.screen === null && !o.screenOffline) || o.push === null);
const duplicated = (o) => o.screenDuplicates > 0 || o.pushTimes > 1;
const over = (o, at, seconds) => at === null ? !o.cancelled : at - o.tap > seconds * 1000;
const count = (list, test) => list.filter(test).length;
const totals = (list) => ({
  accepted: list.length, onScreen: count(list, (o) => o.screen !== null), byPush: count(list, (o) => o.push !== null),
  confirmed: count(list, (o) => o.confirmed && !o.cancelled), guestTold: count(list, (o) => o.guestConfirmed !== null && !o.cancelled),
  cancelled: count(list, (o) => o.cancelled), byCatchUp: count(list, (o) => o.by === "catchup"), missing: count(list, missing), missingAtOfflineScreen: count(list, offline), duplicated: count(list, duplicated),
});

console.log(`recount of ${orders.length} orders from ${file.split("/").pop()}`);
console.log(`refused 429: ${count(orders, (o) => o.status === 429)}; never got a connection: ${count(orders, (o) => o.noConnection)}; failed: ${count(orders, (o) => !o.noConnection && o.status !== null && o.status !== 202 && o.status !== 429)}; no answer: ${count(orders, (o) => o.status === null)}`);
console.log(`all accepted: ${JSON.stringify(totals(accepted))}`);
console.log(`\nby step and device: accepted | on the live connection later than ${LIMITS.join("/")} s (never counts) | first sign on the page later than ${LIMITS.join("/")} s | missing | duplicated`);
const groups = new Map();
for (const o of accepted) {
  const key = `${o.step} | ${o.device}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(o);
}
for (const [key, list] of groups) {
  console.log(`${key}: ${list.length} | ${LIMITS.map((s) => count(list, (o) => over(o, o.screen, s))).join("/")} | ${
    list[0].sign === undefined ? "-" : LIMITS.map((s) => count(list, (o) => over(o, o.sign, s))).join("/")} | ${count(list, missing)} | ${count(list, duplicated)}`);
}

const why = (o) => [
  ...(o.status !== null && o.status !== 202 && o.status !== 429 ? [o.noConnection ? "failed: no connection" : `failed ${o.status}`] : []),
  ...(o.accepted === null ? [] : [
    ...(!o.cancelled && o.screen === null ? ["never over the live connection"] : []), ...(!o.cancelled && o.push === null ? ["no push"] : []),
    ...(o.sign === null && !o.cancelled ? ["no sign on the page"] : []), ...(duplicated(o) ? ["duplicated"] : []),
    ...(o.wrong.length ? [`wrong ${o.wrong.join("+")}`] : []), ...(o.problems.length ? [`problems ${o.problems.join("+")}`] : []),
    ...(o.screen !== null && o.screen - o.tap > 5000 ? ["screen over 5 s"] : []),
    ...(!o.cancelled && !o.confirmed ? ["not confirmed"] : []), ...(!o.cancelled && o.confirmed && o.guestConfirmed === null ? ["guest not told"] : []),
  ]),
];
const odd = orders.map((o) => ({ o, why: why(o) })).filter((x) => x.why.length);
const worst = (x) => (x.why.some((w) => /never|no push|no sign|duplicated|wrong|failed/.test(w)) ? 0 : 1);
console.log(`\nanomalies: ${odd.length} (first ${Math.min(50, odd.length)}; times in ms after the guest's tap, - never)`);
for (const { o, why: reasons } of odd.sort((a, b) => worst(a) - worst(b)).slice(0, 50)) {
  const after = (at) => (at === null || at === undefined ? "-" : at - o.tap);
  console.log(`${o.id} ${o.step} ${o.device}: ${reasons.join(", ")} | 202 ${after(o.accepted)} screen ${after(o.screen)} card ${after(o.card)} sign ${after(o.sign)} push ${after(o.push)} confirm ${after(o.confirm)} guest ${after(o.guestConfirmed)} cancel ${after(o.cancel)}`);
}

const report = existsSync(join(dir, "report.json")) ? JSON.parse(readFileSync(join(dir, "report.json"), "utf8")) : null;
if (!report?.total) console.log("\nno report.json to compare with");
else {
  // the report's totals leave out the real pages' own phases
  const load = accepted.filter((o) => !o.step.startsWith("pages ")), mine = totals(load), theirs = report.total;
  const pairs = [["accepted", mine.accepted, theirs.accepted], ["on screen", mine.onScreen, theirs.screenMs.fromTap.n], ["by push", mine.byPush, theirs.pushMs.fromTap.n],
    ["confirmed", mine.confirmed, theirs.confirmed], ["guest told", mine.guestTold, theirs.guestSawConfirmed], ["cancelled", mine.cancelled, theirs.cancels.cancelled],
    // the report counts screen and push losses apart; an order without either is one order here
    ["missing", mine.missing, theirs.missingScreen + theirs.missingPush - count(load, (o) => !o.cancelled && o.screen === null && !o.screenOffline && o.push === null)],
    ["missing at a screen offline", mine.missingAtOfflineScreen, theirs.missingScreenOffline],
    ["by catch-up", mine.byCatchUp, theirs.arrived.catchUp.n],
    ["duplicated", mine.duplicated, Math.max(theirs.duplicateScreen, theirs.duplicatePush)],
    ...LIMITS.map((s) => [`screen later than ${s} s`, count(load, (o) => over(o, o.screen, s)), theirs.screenLater[`over${s}s`]])];
  const differ = pairs.filter(([, a, b]) => a !== b);
  console.log(differ.length ? `\nDIFFERS FROM THE REPORT: ${differ.map(([name, a, b]) => `${name}: recount ${a}, report ${b}`).join("; ")}` : "\nthe recount matches the report's totals");
}
