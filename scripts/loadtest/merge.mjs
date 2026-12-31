// Puts the drivers' result files (.wrangler/loadtest/parts) together into one report: judges every phase on all drivers
// at once and says at the top when the run is not a valid result (a driver missing, stopped or late). Also writes the raw
// orders file. By hand: node scripts/loadtest/merge.mjs <parts folder> <number of drivers>.
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { partsDir, settings } from "./config.mjs";
import { caughtUp, duplicateScreen, isFailure, missingConnected, missingOffline, missingPush, outcome, summarise, timeline } from "./record.mjs";
import { planPhases } from "./spread.mjs";
import { writeOrders, writeReport } from "./report.mjs";
import { why } from "./why.mjs";
import { costReport } from "./cost.mjs";

export const NETWORK = "INCONCLUSIVE: TEST MACHINE NETWORK";
const round = (value) => Math.round(value * 10) / 10;
const percent = (value) => `${Math.round(value * 1000) / 10}%`;

export async function readParts(dir = partsDir) {
  const names = (await readdir(dir).catch(() => [])).filter((name) => /^driver-\d+\.json\.gz$/.test(name));
  const parts = await Promise.all(names.map(async (name) => JSON.parse(gunzipSync(await readFile(join(dir, name))).toString("utf8"))));
  return parts.sort((a, b) => a.driver - b.driver);
}

const addUp = (list) => list.reduce((sum, one) => { for (const [key, value] of Object.entries(one ?? {})) {
  if (typeof value === "number") sum[key] = (sum[key] ?? 0) + value; else sum[key] = addUp([sum[key], value]);
} return sum; }, {});

/** One phase on all drivers together. The test machine's network comes first: over `netShare` it proves nothing. */
export function judge(records, conn, now, s) {
  if (!records.length) return { verdict: "nothing sent" };
  const done = records.filter((r) => r.status !== undefined), accepted = records.filter((r) => r.accepted);
  const share = (part, of) => of ? part / of : 0;
  const network = [["orders never got a connection", share(done.filter((r) => r.net).length, done.length)],
    ["requests and sockets never connected", share((conn.requestsNet ?? 0) + (conn.socketNet ?? 0), (conn.requests ?? 0) + (conn.socketOpens ?? 0))],
    ["orders missing at a screen that could not reconnect", share(records.filter((r) => missingOffline(r, now, s.missingMs)).length, accepted.length)]]
    .filter(([, value]) => value > s.netShare);
  if (network.length) return { verdict: NETWORK, why: network.map(([name, value]) => `${percent(value)} ${name}`).join("; ") };
  const lost = records.filter((r) => missingConnected(r, now, s.missingMs) || missingPush(r, now, s.missingMs)).length;
  if (lost) return { verdict: "limit", why: `${lost} order(s) not at the cashier within ${s.missingMs / 1000} s` };
  // an order still unanswered after slowMs counts as slow too, so a stalled system does not look healthy
  const list = records.filter((r) => r.status !== 429 && !r.net && (r.status !== undefined || now - r.started > s.slowMs));
  const failed = share(list.filter(isFailure).length, list.length);
  if (failed > s.failShare) return { verdict: "limit", why: `${percent(failed)} failed` };
  const slow = share(list.filter((r) => !isFailure(r) && !r.cancelled && !r.screenOffline && (r.screen.length ? r.screen[0].t : now) - (r.tSend ?? r.started) > s.slowMs).length, list.length);
  if (slow > s.slowShare) return { verdict: "limit", why: `${percent(slow)} slower than ${s.slowMs / 1000} s to the cashier` };
  return { verdict: "passed" };
}

export async function merge(parts, s) {
  // a step the drivers cut short says nothing against the rest of the run, so it is kept apart
  const invalid = [], cut = {}, notStarted = {};
  for (let d = 0; d < s.drivers; d++) {
    const part = parts.find((one) => one.driver === d), who = `driver ${d + 1} of ${s.drivers}`;
    if (!part) { invalid.push(`${who} gave no result (it did not start, or died before its first phase ended)`); continue; }
    if (!part.done) invalid.push(`${who} stopped early, after ${part.phases.at(-1)?.name ?? "no phase"}`);
    if (part.aborted) invalid.push(`${who} stopped sending: ${part.aborted}`);
    if (part.lateStartS > 10) invalid.push(`${who} started ${part.lateStartS} s late`);
    for (const phase of part.phases.filter((one) => one.cut)) (cut[phase.name] ??= []).push(d + 1);
    for (const name of part.skipped ?? []) (notStarted[name] ??= []).push(d + 1);
  }
  const records = parts.flatMap((part) => part.records.map((r) => ({ ...r, wrong: new Set(r.wrong), cafe: { i: r.cafe, slug: r.slug }, order: { mode: r.mode } })));
  const now = parts.length ? Math.max(...parts.map((part) => part.endedAt)) : Date.now();
  const started = parts.length ? Math.min(...parts.map((part) => part.startedAt)) : now;
  const load = records.filter((r) => !r.extra);
  const phases = [], machines = [];
  for (const planned of planPhases(s)) {
    const of = parts.map((part) => ({ part, phase: part.phases.find((one) => one.name === planned.name) })).filter((one) => one.phase);
    if (!of.length) continue;
    const list = load.filter((r) => r.phase === planned.name), conn = addUp(of.map(({ phase }) => phase.conn));
    for (const { part, phase } of of) machines.push({ phase: planned.name, driver: part.driver + 1, ...phase.driver, ...phase.conn });
    const worst = (key) => Math.max(...of.map(({ phase }) => phase.driver[key]));
    const verdict = judge(list, conn, now, s);
    if (of.length < s.drivers) verdict.note = `only ${of.length} of ${s.drivers} drivers sent`;
    phases.push({ name: planned.name, kind: planned.kind, plannedRate: planned.planned, achievedRate: round(list.length / planned.seconds),
      acceptedRate: round(list.filter((r) => r.accepted).length / planned.seconds), ...verdict, conn,
      driver: { cpuPercent: worst("cpuPercent"), machineCpuPercent: worst("machineCpuPercent"), loopLagP99Ms: worst("loopLagP99Ms"), lateSendP99Ms: worst("lateSendP99Ms") },
      driverLimited: of.some(({ phase }) => phase.driverLimited), ...summarise(list, now, s.missingMs) });
  }
  // the limit is the first step that the system, not the test machines, failed
  let limit = null, passed = null;
  for (const phase of phases.filter((one) => one.kind === "step")) {
    if (phase.verdict === "limit") { limit = { step: phase.name, why: phase.why }; break; }
    if (phase.verdict === "passed" && !phase.note) passed = phase.plannedRate;
  }
  const inconclusive = phases.filter((one) => one.verdict === NETWORK).map((one) => one.name);

  // one line for every order, so each can be checked on its own: ids and times only, no names or numbers
  await writeOrders(records.map((r) => ({ id: r.id, cafe: r.cafe.slug, step: r.phase, device: r.device, mode: r.order.mode, status: r.status ?? null, noConnection: r.net === true,
    tap: r.tSend ?? r.started, accepted: r.accepted ? r.tAccept : null, screen: r.screen[0]?.t ?? null, screenOffline: Boolean(r.screenOffline) && !r.backAgain,
    by: r.screen.length ? caughtUp(r) ? "catchup" : "ring" : null,
    ...(r.card === undefined ? {} : { card: r.card, sign: r.sign }), screenTimes: r.screen.length, push: r.push[0] ?? null, pushTimes: r.push.length,
    confirm: r.tConfirm ?? null, guestConfirmed: r.tGuestConfirmed ?? null, ready: r.tReady ?? null, guestReady: r.tGuestReady ?? null,
    confirmed: r.confirmOk === true, cancelled: r.cancelled === true, screenDuplicates: r.screenDuplicates, cancel: r.tCancel ?? null, cancelOnScreen: r.tCancelScreen ?? null,
    cancelPush: r.tCancelPush ?? null, outcome: outcome(r, now, s.missingMs), wrong: [...r.wrong], problems: r.problems })), ["full", "why"].includes(s.profile));

  const kinds = (r) => [...(missingConnected(r, now, s.missingMs) ? ["missing_screen"] : []), ...(missingOffline(r, now, s.missingMs) ? ["missing_screen_offline"] : []),
    ...(missingPush(r, now, s.missingMs) ? ["missing_push"] : []), ...(duplicateScreen(r) ? ["duplicate_screen"] : []), ...(r.push.length > 1 ? ["duplicate_push"] : []),
    ...(r.wrong.size ? ["wrong"] : [])];
  const bad = load.map((r) => ({ kinds: kinds(r), r })).filter((x) => x.kinds.length);
  const hotPhase = phases.find((one) => one.kind === "hot"), hot = parts.find((part) => part.hot !== undefined)?.hot;
  const inHot = hotPhase ? load.filter((r) => r.phase === hotPhase.name) : [];
  return {
    profile: s.profile, cafes: parts.reduce((sum, part) => sum + part.cafes, 0), drivers: s.drivers, started: new Date(started).toISOString(),
    minutes: round((now - started) / 60_000), orders: load.length, invalid, inconclusive,
    cutShort: Object.entries(cut).map(([phase, by]) => ({ phase, by })), notStarted: Object.entries(notStarted).map(([phase, by]) => ({ phase, by })),
    // every order that never reached a screen that had, or got again, a connection: by phase, with how that screen stood
    lost: records.filter((r) => missingConnected(r, now, s.missingMs)).map((r) => ({ phase: r.phase, cafe: r.cafe.i, id: r.id, line: r.line })), why: why(parts, planPhases(s)), d1: costReport(parts, planPhases(s)),
    limit: limit ? { ...limit, lastPassedRate: passed } : { step: null, lastPassedRate: passed, why: "no judged step reached the limit" },
    dropped: parts.flatMap((part) => part.dropped), phases, machines,
    clocks: parts.map((part) => ({ driver: part.driver + 1, offsetMs: part.clockOffsetMs, lateStartS: part.lateStartS })),
    total: summarise(load, now, s.missingMs),
    ...(hotPhase ? { hot: { hotCafe: summarise(inHot.filter((r) => r.cafe.i === hot), now, s.missingMs), otherCafes: summarise(inHot.filter((r) => r.cafe.i !== hot), now, s.missingMs) } } : {}),
    bad: bad.slice(0, 50).map((x) => ({ kinds: x.kinds, ...timeline(x.r) })), badCount: bad.length,
    stats: addUp(parts.map((part) => part.stats)), connections: addUp(phases.map((one) => one.conn)),
    ...(parts.some((part) => part.pages) ? { pages: parts.find((part) => part.pages).pages } : {}),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, drivers] = process.argv.slice(2);
  const s = settings(process.env.LT_PROFILE || "smoke", { ...process.env, ...(drivers ? { LT_DRIVERS: drivers } : {}) });
  console.log(await writeReport(await merge(await readParts(dir || partsDir), s)));
}
