// The load test's driver, one test machine's share of the run: opens its cafes' cashier screens and their part of the push
// sink, sends its share of every phase's guests in Poisson arrivals from the agreed start time, lets the cashiers answer
// and writes down every order (merge.mjs judges all drivers together). One process and one clock for both ends of an
// order. Also records its own connections and whether it was itself the bottleneck.
import { cpus } from "node:os";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { Cashier } from "./cashier.mjs";
import { between, check, makeOrder, sendOrder } from "./guest.mjs";
import { receiver } from "./push.mjs";
import { contentProblems, isFailure, percentiles } from "./record.mjs";
import { pageCafes } from "./cafes.mjs";
import { writePart } from "./report.mjs";
import { seenSince } from "./why.mjs";
import { costPhase, costs } from "./cost.mjs";
import { assign, hotCafeOf, planPhases, shardsOf } from "./spread.mjs";
import { openConnections, openSocket, request, startCounting, window_ } from "./net.mjs";
import { log } from "./cloudflare.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function drive(state, s) {
  const records = new Map(), tables = new Map();
  const owner = assign(state.cafes, s.drivers, s.pages);
  const mine = state.cafes.filter((cafe) => owner[cafe.i] === s.driver);
  const weight = (cafes) => cafes.reduce((sum, cafe) => sum + cafe.weight, 0);
  const share = weight(mine) / weight(state.cafes);
  startCounting(s.pool);
  log(`driver ${s.driver + 1} of ${s.drivers}: ${mine.length} cafes, ${round(share * 100)}% of the load`);
  const stats = { reauthorized: 0, openTimeouts: 0, deadLines: 0, lineFallbacks: 0, closes: {}, checksLimited: 0, guestSocketErrors: 0,
    pushUnreadable: 0, unknownOrders: 0, sinkDrops: 0, sentTwiceOnOneConnection: 0 };
  const run = { s, stats, menu: state.menu, labKey: state.labKey, staffOrigin: state.staffOrigin, ownerOrigin: state.ownerOrigin,
    liveForMs: s.settleMs + s.confirmMs[1] + s.readyMs[1] + 30_000,
    tables: (cafe) => tables.get(cafe.i) ?? tables.set(cafe.i, new Map()).get(cafe.i),
    free(record) {
      if (record.freed || !record.order.tableNumber) return;
      record.freed = true;
      const busy = run.tables(record.cafe);
      busy.set(record.order.tableNumber, Math.max(0, (busy.get(record.order.tableNumber) ?? 1) - 1));
    } };
  const dropped = new Set();
  let screens = null;
  let acceptedSeen = 0;
  const drops = (record) => {
    if (!s.dropNth) return false;
    if (record.dropped !== undefined) return record.dropped;
    // decided at the first delivery: the Nth order that reaches either end loses all of them; not one that will be cancelled
    record.dropped = !record.wantsCancel && ++acceptedSeen === s.dropNth;
    if (record.dropped) dropped.add(record.id);
    return record.dropped;
  };

  // `rangAgain`: the app would have rung an order it already had a second time (cashier.mjs)
  run.onOrder = (cafe, message, conn, rangAgain = false) => {
    const now = Date.now(), record = records.get(message.id);
    if (!record) { stats.unknownOrders++; return; }
    if (drops(record)) return;
    if (conn.ids.has(message.id)) stats.sentTwiceOnOneConnection++;
    conn.ids.add(message.id);
    if (rangAgain) record.screenDuplicates++;
    if (!record.screen.length) {
      const screen = cashiers[cafe.i];
      record.reconnected = conn.openedAt > (record.tSend ?? record.started) || screen.closed4001.some((t) => t > (record.tSend ?? record.started) && t <= now);
      for (const what of contentProblems(record.order.expected, message.order)) record.wrong.add(`screen_${what}`);
      if (message.type === "order") record.heldOnScreen = true;
      // a real page's cashier taps for itself (screens.mjs)
      if (!screen.manual) setTimeout(() => void confirm(cafe, record, message.order), between(s.confirmMs) + (record.wantsCancel ? 8000 : 0));
    }
    record.screen.push({ t: now, conn: conn.n, type: message.type, opened: conn.openedAt, after: conn.after });
  };
  run.onAnswered = (cafe, message) => {
    const record = records.get(message.id);
    if (record && message.cancelled) record.tCancelScreen ??= Date.now();
  };
  const onPush = (cafeIndex, body) => {
    const now = Date.now();
    let payload;
    try { payload = read[cafeIndex](body); } catch { stats.pushUnreadable++; return; }
    const record = records.get(payload.o);
    if (!record) { stats.unknownOrders++; return; }
    screens?.push(cafeIndex, payload);
    if (payload.kind === "cancel") { record.tCancelPush ??= now; return; }
    if (payload.kind !== "pager" || drops(record)) return;
    for (const what of contentProblems(record.order.expected, payload)) record.wrong.add(`push_${what}`);
    record.push.push(now);
  };

  async function confirm(cafe, record, order) {
    if (run.stopping || record.cancelled) return;
    const screen = cashiers[cafe.i];
    record.stampAsked = order.s === 1;
    record.tConfirm = Date.now();
    const answer = await screen.tap(record.id, record.stampAsked ? { action: "done", stamp: {} } : { action: "done" });
    record.confirmMs = Date.now() - record.tConfirm;
    record.confirmBy = answer.by;
    if (!settleConfirm(record, answer.status, answer.body) || record.cancelled) return;
    setTimeout(async () => {
      if (run.stopping) return;
      record.tReady = Date.now();
      settleReady(record, (await screen.tap(record.id, { action: "ready" })).status);
    }, between(s.readyMs));
  }
  /** What a Confirm's answer means, and that the guest hears it. */
  function settleConfirm(record, status, body) {
    record.confirmOk = status === 200 || status === 204;
    if (!record.confirmOk) { record.problems.push(`confirm_${status}`); return false; }
    run.free(record);
    record.stampOk = body?.stamp?.ok === true;
    if (record.stampAsked && !record.stampOk) record.problems.push(`stamp_${body?.stamp?.error ?? "none"}`);
    if (record.cancelled) return true;
    // a page with no live connection learns by asking; one whose connection has not spoken in 10 s is checked too
    if (!record.live || !record.tLiveOpen) setTimeout(() => void check(run, record, "confirmed"), 1000);
    else setTimeout(() => { if (!record.guestConfirmed) { record.problems.push("live_confirm_not_heard"); void check(run, record, "confirmed"); } }, 10_000);
    return true;
  }
  function settleReady(record, status) {
    if (status !== 200) { record.problems.push(`ready_${status}`); return; }
    if (!record.live || !record.tLiveOpen) setTimeout(() => void check(run, record, "ready"), 1000);
    else setTimeout(() => { if (!record.guestReady) record.problems.push("live_ready_not_heard"); }, 10_000);
  }
  run.settleConfirm = settleConfirm;
  run.settleReady = settleReady;

  // ---- the two ends ----
  const read = state.cafes.map((cafe) => receiver(cafe.push));
  const sinks = shardsOf(s.driver, s.drivers).map((shard) => listen(`${state.sinkOrigin.replace(/^http/, "ws")}/listen/${state.sinkKey}/${shard}`, onPush));
  await Promise.all(sinks.map((sink) => sink.opened));
  // the biggest cafes may have a real cashier page instead of a simulated screen
  const real = s.pages ? pageCafes(state.cafes, s.pages).filter((cafe) => owner[cafe.i] === s.driver) : [];
  if (real.length) {
    const names = new Set(real.map((cafe) => cafe.i));
    let guest = 0;
    run.guestName = (cafe) => names.has(cafe.i) ? `Guest P${++guest}` : null;
    // loaded only here: a run without pages needs no browser
    screens = await (await import("./screens.mjs")).openScreens(state, run, real);
  }
  const cashiers = [];
  for (const [n, cafe] of mine.entries()) {
    cashiers[cafe.i] = screens?.has(cafe) ? screens.shim(cafe) : new Cashier(cafe, run);
    cashiers[cafe.i].open();
    if (n % 10 === 9) await sleep(200);
  }
  const all_ = () => mine.map((cafe) => cashiers[cafe.i]);
  for (let i = 0; i < 150 && all_().some((c) => !c.conn); i++) await sleep(200);
  const connected = all_().filter((c) => c.conn).length;
  log(`cashier screens connected: ${connected}/${mine.length}`);
  if (connected < mine.length * 0.95) { all_().forEach((c) => c.stop()); sinks.forEach((x) => x.close()); throw new Error(`only ${connected}/${mine.length} cashier screens connected`); }

  // every driver starts each phase at the same wall-clock time
  const clockOffsetMs = state.mode === "hosted" ? await clockOffset(state.sinkOrigin) : 0;
  const t0 = s.startAt ? s.startAt - clockOffsetMs : Date.now() + s.warmupS * 1000;
  const lateStartS = round(Math.max(0, Date.now() - t0) / 1000);
  log(`clock offset ${clockOffsetMs} ms; first step in ${round((t0 - Date.now()) / 1000)} s`);
  await sleep(Math.max(0, t0 - Date.now()));
  // LT_AWAY (debug): the biggest cafe's simulated screen loses its connection for a while
  if (s.away) {
    const cafe = mine.filter((one) => !screens?.has(one)).sort((a, b) => b.weight - a.weight)[0];
    setTimeout(() => { log(`cafe ${cafe.i}: screen away for ${s.away.seconds} s`); cashiers[cafe.i].away(s.away.seconds * 1000); }, s.away.after * 1000);
  }

  // ---- guests ----
  const cumulative = [];
  mine.reduce((sum, cafe, i) => (cumulative[i] = sum + cafe.weight), 0);
  const pickCafe = (skip) => {
    for (let tries = 0; ; tries++) {
      const x = Math.random() * cumulative.at(-1);
      let low = 0, high = cumulative.length - 1;
      while (low < high) { const mid = (low + high) >> 1; if (cumulative[mid] > x) high = mid; else low = mid + 1; }
      if (mine[low].i !== skip || tries > 5) return mine[low];
    }
  };
  let total = 0, aborted = null;
  const started = Date.now(), deadline = started + s.maxMinutes * 60_000, maxOrders = Math.ceil(s.maxOrders * Math.min(1, share * 1.2)) + 500;
  const phases = [], skipped = [];
  let failedRate = Infinity;
  const send = (phase, cafe, change) => {
    const order = makeOrder(run, cafe);
    const record = { id: order.id, order, cafe, phase: phase.name, started: Date.now(), screen: [], push: [], wrong: new Set(), problems: [], screenDuplicates: 0,
      wantsCancel: Math.random() < s.cancelShare, ...change };
    records.set(order.id, record);
    phase.records.push(record);
    total++;
    void Promise.resolve(screens?.has(cafe) ? screens.sending(record) : null).then(() => sendOrder(run, record)).catch((error) => record.problems.push(`driver_${error.name}`));
    return record;
  };
  /** Poisson arrivals at rate(seconds since the start) for `seconds`. */
  const arrivals = async (phase, rate, from, seconds, choose, lag) => {
    const end = from + seconds * 1000;
    let next = Math.max(from, Date.now());
    while (!aborted && !phase.cut) {
      next += -Math.log(1 - Math.random()) * 1000 / rate((next - from) / 1000);
      if (next >= end) break;
      const wait = next - Date.now();
      if (wait > 1) await sleep(wait); else lag.push(-wait);
      if (total >= maxOrders) { aborted = `cap of ${maxOrders} orders`; break; }
      if (Date.now() > deadline) { aborted = `cap of ${s.maxMinutes} minutes`; break; }
      choose(phase);
    }
    if (!aborted && !phase.cut) await sleep(Math.max(0, end - Date.now()));
  };
  const runPhase = async ({ name, planned, seconds, at }, streams) => {
    const phase = { name, planned, seconds, records: [], lag: [] };
    await sleep(Math.max(0, t0 + at * 1000 - Date.now()));
    phases.push(phase);
    costPhase(name);   // the answers that come from now on are this phase's, also the drain after the last one
    const loop = monitorEventLoopDelay({ resolution: 10 });
    loop.enable();
    const cpu = process.cpuUsage(), from = Date.now(), machine = machineTimes(), since = window_();
    const judge = setInterval(() => judgeNow(phase, Date.now() - from), 5000);
    await Promise.all(streams.map((stream) => arrivals(phase, stream.rate, t0 + at * 1000, seconds, stream.choose, phase.lag)));
    clearInterval(judge);
    loop.disable();
    const wall = Math.max(1, Date.now() - from), used = process.cpuUsage(cpu);
    phase.conn = since();
    phase.driver = { sendRate: round(phase.records.length / seconds), loopLagP99Ms: round(loop.percentile(99) / 1e6), loopLagMaxMs: round(loop.max / 1e6),
      cpuPercent: round((used.user + used.system) / 10 / wall), machineCpuPercent: machineBusy(machine), lateSendP99Ms: percentiles(phase.lag).p99 ?? 0, seconds: round(wall / 1000) };
    phase.driverLimited = phase.driver.loopLagP99Ms > 100 || phase.driver.cpuPercent > 85 || (real.length > 0 && phase.driver.machineCpuPercent > 90) || phase.driver.lateSendP99Ms > 500;
    log(`${name}: sent ${phase.records.length} (${phase.driver.sendRate}/s), accepted ${phase.records.filter((r) => r.accepted).length}, on screen ${phase.records.filter((r) => r.screen.length).length}, cpu ${phase.driver.cpuPercent}%, loop p99 ${phase.driver.loopLagP99Ms} ms`);
    log(`${name}: most open connections ${phase.conn.maxOpen} (now ${openConnections()}), never connected: ${phase.conn.requestsNet}/${phase.conn.requests} requests, ${phase.conn.socketNet}/${phase.conn.socketOpens} sockets ${JSON.stringify(phase.conn.connectFailures)}, reconnects ${phase.conn.reconnects}, guests over the socket cap ${phase.conn.guestOverCap}`);
    await save(false);
  };
  // the storm stop: this driver's own, so its thresholds are its share of the whole run's
  // Not before the step has run `minStepS`, so that even a failing one has figures (its D1 cost table).
  function judgeNow(phase, ranMs) {
    if (ranMs < s.minStepS * 1000) return;
    const recent = phase.records.filter((r) => r.tAccept && Date.now() - r.tAccept < 15_000);
    const failed = (r) => isFailure(r) || r.net;
    if (recent.length >= Math.max(10, 50 * share) && recent.filter(failed).length / recent.length > 0.5) aborted = "error storm: over half of the last 15 s failed";
    const list = phase.records.filter((r) => r.status !== undefined && r.status !== 429);
    if (phase.name.startsWith("step") && list.length >= Math.max(20, 200 * share) && list.filter(isFailure).length / list.length > 0.2) phase.cut = true;
  }

  /** What this driver knows now; written after every phase too, so a driver that dies leaves what it had. */
  async function save(done, extra = {}) {
    const now = Date.now();
    await writePart({ driver: s.driver, drivers: s.drivers, done, aborted, lateStartS, clockOffsetMs, startedAt: started, endedAt: now, cafes: mine.length, share,
      hot: run.hot, dropped: [...dropped], stats, t0, errors: seenSince(t0), cost: costs(), ...extra,
      skipped, phases: phases.map(({ name, planned, seconds, driver, conn, driverLimited, cut }) => ({ name, planned, seconds, driver, conn, driverLimited, cut: cut === true })),
      records: [...records.values()].map((r) => kept(r, cashiers[r.cafe.i], screens, s)) });
  }

  const hotCafe = s.hot ? hotCafeOf(state.cafes, s.pages) : null;
  if (hotCafe) run.hot = hotCafe.i;
  const base = (phase) => send(phase, pickCafe(-1));
  const flat = (rate) => [{ rate: () => rate * share, choose: base }];
  for (const planned of planPhases(s)) {
    if (aborted) break;
    // with LT_STOP_AFTER_CUT, a step this driver had to cut short is the last: higher ones are not started
    if (planned.kind === "step" && planned.planned > failedRate) { skipped.push(planned.name); continue; }
    if (planned.kind === "step" || planned.kind === "recover") {
      await runPhase(planned, flat(planned.planned));
      if (s.stopAfterCut && planned.kind === "step" && phases.at(-1).cut) failedRate = planned.planned;
    }
    else if (planned.kind === "jump") {
      const { from, to, ramp } = s.jump;
      await runPhase(planned, [{ rate: (t) => share * (t >= ramp ? to : from + (to - from) * t / ramp), choose: base }]);
    } else {
      // the others keep their share of the base rate without the hot cafe; its own driver adds its orders
      const others = share - (owner[hotCafe.i] === s.driver ? hotCafe.weight / weight(state.cafes) : 0);
      const rest = others / (1 - hotCafe.weight / weight(state.cafes));
      await runPhase(planned, [{ rate: () => s.hot.base * rest, choose: (phase) => send(phase, pickCafe(hotCafe.i)) },
        ...(owner[hotCafe.i] === s.driver ? [{ rate: () => s.hot.perMinute / 60, choose: (phase) => send(phase, hotCafe) }] : [])]);
    }
  }

  // ---- the real pages' own checks, after the load so they do not count against the limit ----
  if (screens && !aborted) {
    const extra = (name) => { const phase = { name, records: [] }; return (cafe, change) => send(phase, cafe, { extra: true, ...change }); };
    await screens.settle(120);
    await screens.burst(extra("pages burst"));
    await screens.lateCheck(extra("pages late"));
    await screens.backgroundCheck(extra("pages background tab"));
  }

  // ---- the end: what is still on its way ----
  log(`draining ${s.drainS} s`);
  await sleep(s.drainS * 1000);
  if (screens) await screens.settle(90);
  const pages = screens ? (await screens.close(), screens.report(Date.now())) : null;
  run.stopping = true;
  all_().forEach((c) => c.stop());
  for (const record of records.values()) record.endLive?.();
  for (const shard of shardsOf(s.driver, s.drivers)) {
    const answer = await request(`${state.sinkOrigin}/stats/${state.sinkKey}/${shard}`);
    try { stats.sinkDrops += JSON.parse(answer.text).dropped; } catch { /* not read */ }
  }
  sinks.forEach((x) => x.close());
  await save(true, pages ? { pages } : {});
}

/** The fields of a record that leave this machine: ids, times and results. Never the guest's cookie, name or number. */
const FIELDS = ["id", "phase", "started", "tSend", "tAccept", "status", "reason", "net", "accepted", "unrung", "push", "problems", "screenDuplicates", "reconnected",
  "cancelled", "tCancel", "tCancelScreen", "tCancelPush", "tConfirm", "confirmOk", "tGuestConfirmed", "guestConfirmed", "tReady", "tGuestReady", "tLiveOpen",
  "stampAsked", "stampOk", "extra", "dropped"];
function kept(r, cashier, screens, s) {
  const out = Object.fromEntries(FIELDS.map((key) => [key, r[key]]));
  const late = r.accepted && r.tSend !== undefined && (!r.screen.length || r.screen[0].t - r.tSend > s.slowMs);
  const lost = r.accepted && !r.screen.length && r.tSend !== undefined;
  return { ...out, screen: r.screen.map(({ t, type, opened, after }) => ({ t, type, opened, after })), wrong: [...r.wrong], cafe: r.cafe.i, slug: r.cafe.slug, mode: r.order.mode,
    screenOffline: late ? Boolean(cashier?.offline?.(r.tSend, r.screen[0]?.t ?? Date.now())) : false,
    ...(lost ? { backAgain: Boolean(cashier?.back?.(r.tSend)), line: cashier?.stood?.(r.tSend, r.id) ?? "a real cashier page" } : {}),
    device: screens?.device(r.cafe) ?? "simulated", ...(screens?.has(r.cafe) ? { card: screens.cardAt(r.id) ?? null, sign: screens.signAt(r.id) ?? null } : {}) };
}

/** Server time minus this machine's, from the Date header's change of second (about one round trip exact). */
async function clockOffset(origin) {
  let last = null;
  for (let i = 0; i < 80; i++) {
    const from = Date.now(), answer = await request(`${origin}/up/clock/0`), to = Date.now();
    const second = Date.parse(answer.headers?.date ?? "");
    if (last !== null && second > last) return Math.round(second - (from + to) / 2);
    if (Number.isFinite(second)) last = second;
    await sleep(25);
  }
  return 0;
}
const machineTimes = () => cpus().reduce((sum, cpu) => { const t = cpu.times; return [sum[0] + t.idle, sum[1] + t.user + t.nice + t.sys + t.idle + t.irq]; }, [0, 0]);
const machineBusy = ([idle, total]) => { const [i, t] = machineTimes(); return t > total ? Math.round(100 - 100 * (i - idle) / (t - total)) : 0; };
const round = (value) => Math.round(value * 10) / 10;

/** The driver's connection to one shard of the sink; opened again if it drops. */
function listen(url, onPush) {
  let socket, ping, closed = false, ready;
  const opened = new Promise((resolve, reject) => { ready = resolve; setTimeout(() => reject(new Error("the push sink did not answer")), 30_000).unref(); });
  const open = () => {
    socket = openSocket("sink", url, [], {});
    socket.onopen = () => { ready(); ping = setInterval(() => socket.readyState === 1 && socket.send("ping"), 30_000); };
    socket.onmessage = (event) => {
      if (event.data === "pong") return;
      const { c, b } = JSON.parse(event.data);
      onPush(c, Buffer.from(b, "base64"));
    };
    socket.onclose = () => { clearInterval(ping); if (!closed) setTimeout(open, 500); };
    socket.onerror = () => {};
  };
  open();
  return { opened, close: () => { closed = true; clearInterval(ping); socket.close(); } };
}
