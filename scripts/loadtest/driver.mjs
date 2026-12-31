// The load test's driver: opens every cafe's cashier screen and the push sink, sends guests in Poisson arrivals through
// the planned phases, lets the cashiers answer, judges each step against the limit, and reconciles every accepted order.
// One process and one clock for both ends. Also records whether the driver itself was the bottleneck.
import { monitorEventLoopDelay } from "node:perf_hooks";
import { Cashier } from "./cashier.mjs";
import { between, check, makeOrder, sendOrder } from "./guest.mjs";
import { receiver } from "./push.mjs";
import { contentProblems, duplicateScreen, isFailure, missingPush, missingScreen, percentiles, summarise, timeline } from "./record.mjs";
import { SHARDS } from "./shards.mjs";
import { log } from "./cloudflare.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function drive(state, s) {
  const records = new Map(), tables = new Map();
  const stats = { reauthorized: 0, openTimeouts: 0, deadLines: 0, lineFallbacks: 0, closes: {}, checksLimited: 0, guestSocketErrors: 0,
    pushUnreadable: 0, unknownOrders: 0, sinkDrops: 0 };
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
  let acceptedSeen = 0;
  const drops = (record) => {
    if (!s.dropNth) return false;
    if (record.dropped !== undefined) return record.dropped;
    // decided at the first delivery: the Nth order that reaches either end loses all of them; not one that will be cancelled
    record.dropped = !record.wantsCancel && ++acceptedSeen === s.dropNth;
    if (record.dropped) dropped.add(record.id);
    return record.dropped;
  };

  run.onOrder = (cafe, message, conn) => {
    const now = Date.now(), record = records.get(message.id);
    if (!record) { stats.unknownOrders++; return; }
    if (drops(record)) return;
    const again = conn.ids.has(message.id);
    conn.ids.add(message.id);
    if (again) record.screenDuplicates++;
    if (!record.screen.length) {
      const screen = cashiers[cafe.i];
      record.reconnected = conn.openedAt > (record.tSend ?? record.started) || screen.closed4001.some((t) => t > (record.tSend ?? record.started) && t <= now);
      for (const what of contentProblems(record.order.expected, message.order)) record.wrong.add(`screen_${what}`);
      if (message.type === "order") record.heldOnScreen = true;
      setTimeout(() => void confirm(cafe, record, message.order), between(s.confirmMs) + (record.wantsCancel ? 8000 : 0));
    }
    record.screen.push({ t: now, conn: conn.n, type: message.type });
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
    record.confirmOk = answer.status === 200 || answer.status === 204;
    if (!record.confirmOk) { record.problems.push(`confirm_${answer.status}`); return; }
    run.free(record);
    record.stampOk = answer.body?.stamp?.ok === true;
    if (record.stampAsked && !record.stampOk) record.problems.push(`stamp_${answer.body?.stamp?.error ?? "none"}`);
    if (record.cancelled) return;
    // a page with no live connection learns by asking; one whose connection has not spoken in 10 s is checked too
    if (!record.live || !record.tLiveOpen) setTimeout(() => void check(run, record, "confirmed"), 1000);
    else setTimeout(() => { if (!record.guestConfirmed) { record.problems.push("live_confirm_not_heard"); void check(run, record, "confirmed"); } }, 10_000);
    setTimeout(async () => {
      if (run.stopping) return;
      record.tReady = Date.now();
      const ready = await screen.tap(record.id, { action: "ready" });
      if (ready.status !== 200) { record.problems.push(`ready_${ready.status}`); return; }
      if (!record.live || !record.tLiveOpen) setTimeout(() => void check(run, record, "ready"), 1000);
      else setTimeout(() => { if (!record.guestReady) record.problems.push("live_ready_not_heard"); }, 10_000);
    }, between(s.readyMs));
  }

  // ---- the two ends ----
  const read = state.cafes.map((cafe) => receiver(cafe.push));
  const sinks = [];
  for (let shard = 0; shard < SHARDS; shard++) sinks.push(listen(`${state.sinkOrigin.replace(/^http/, "ws")}/listen/${state.sinkKey}/${shard}`, onPush));
  await Promise.all(sinks.map((sink) => sink.opened));
  const cashiers = state.cafes.map((cafe) => new Cashier(cafe, run));
  for (const [i, cashier] of cashiers.entries()) { cashier.open(); if (i % 10 === 9) await sleep(200); }
  for (let i = 0; i < 150 && cashiers.some((c) => !c.conn); i++) await sleep(200);
  const connected = cashiers.filter((c) => c.conn).length;
  log(`cashier screens connected: ${connected}/${cashiers.length}`);
  if (connected < cashiers.length * 0.95) { cashiers.forEach((c) => c.stop()); sinks.forEach((x) => x.close()); throw new Error(`only ${connected}/${cashiers.length} cashier screens connected`); }
  await sleep(s.warmupS * 1000);

  // ---- guests ----
  const cumulative = [];
  state.cafes.reduce((sum, cafe, i) => (cumulative[i] = sum + cafe.weight), 0);
  const pickCafe = (skip) => {
    for (let tries = 0; ; tries++) {
      const x = Math.random() * cumulative.at(-1);
      let low = 0, high = cumulative.length - 1;
      while (low < high) { const mid = (low + high) >> 1; if (cumulative[mid] > x) high = mid; else low = mid + 1; }
      if (low !== skip || tries > 5) return state.cafes[low];
    }
  };
  let total = 0, aborted = null;
  const started = Date.now(), deadline = started + s.maxMinutes * 60_000;
  const phases = [];
  const send = (phase, cafe) => {
    const order = makeOrder(run, cafe);
    const record = { id: order.id, order, cafe, phase: phase.name, started: Date.now(), screen: [], push: [], wrong: new Set(), problems: [], screenDuplicates: 0,
      wantsCancel: Math.random() < s.cancelShare };
    records.set(order.id, record);
    phase.records.push(record);
    total++;
    void sendOrder(run, record).catch((error) => record.problems.push(`driver_${error.name}`));
  };
  /** Poisson arrivals at rate(seconds since the start) for `seconds`. */
  const arrivals = async (phase, rate, seconds, choose, lag) => {
    const from = Date.now(), end = from + seconds * 1000;
    let next = from;
    while (!aborted && !phase.cut) {
      next += -Math.log(1 - Math.random()) * 1000 / rate((next - from) / 1000);
      if (next >= end) break;
      const wait = next - Date.now();
      if (wait > 1) await sleep(wait); else lag.push(-wait);
      if (total >= s.maxOrders) { aborted = `cap of ${s.maxOrders} orders`; break; }
      if (Date.now() > deadline) { aborted = `cap of ${s.maxMinutes} minutes`; break; }
      choose(phase);
    }
    if (!aborted && !phase.cut) await sleep(Math.max(0, end - Date.now()));
  };
  const runPhase = async (name, planned, seconds, streams) => {
    const phase = { name, planned, seconds, records: [], lag: [] };
    phases.push(phase);
    const loop = monitorEventLoopDelay({ resolution: 10 });
    loop.enable();
    const cpu = process.cpuUsage(), from = Date.now();
    const judge = setInterval(() => judgeNow(phase), 5000);
    await Promise.all(streams.map((stream) => arrivals(phase, stream.rate, seconds, stream.choose, phase.lag)));
    clearInterval(judge);
    loop.disable();
    const wall = Date.now() - from, used = process.cpuUsage(cpu);
    phase.driver = { sendRate: round(phase.records.length / (wall / 1000)), loopLagP99Ms: round(loop.percentile(99) / 1e6), loopLagMaxMs: round(loop.max / 1e6),
      cpuPercent: round((used.user + used.system) / 10 / wall), lateSendP99Ms: percentiles(phase.lag).p99 ?? 0, seconds: round(wall / 1000) };
    log(`${name}: sent ${phase.records.length} (${phase.driver.sendRate}/s), accepted ${phase.records.filter((r) => r.accepted).length}, on screen ${phase.records.filter((r) => r.screen.length).length}, cpu ${phase.driver.cpuPercent}%, loop p99 ${phase.driver.loopLagP99Ms} ms`);
  };
  /** The limit: over failShare failed, over slowShare slower than slowMs to the cashier, or an order not at the cashier in missingMs. */
  const verdict = (phase, final) => {
    // an order still unanswered after slowMs counts as slow too, so a stalled system does not look healthy
    const now = Date.now(), list = phase.records.filter((r) => r.status !== 429 && (r.status !== undefined || now - r.started > s.slowMs));
    if (!list.length) return null;
    const lost = phase.records.filter((r) => missingScreen(r, now, s.missingMs) || missingPush(r, now, s.missingMs)).length;
    if (lost) return `${lost} order(s) not at the cashier within ${s.missingMs / 1000} s`;
    const failed = list.filter(isFailure).length / list.length;
    const slow = list.filter((r) => !isFailure(r) && !r.cancelled && (r.screen.length ? r.screen[0].t : now) - (r.tSend ?? r.started) > s.slowMs).length / list.length;
    if ((final || list.length >= 100) && failed > s.failShare) return `${round(failed * 100)}% failed`;
    if ((final || list.length >= 100) && slow > s.slowShare) return `${round(slow * 100)}% slower than ${s.slowMs / 1000} s to the cashier`;
    return null;
  };
  function judgeNow(phase) {
    const recent = phase.records.filter((r) => r.tAccept && Date.now() - r.tAccept < 15_000);
    if (recent.length >= 50 && recent.filter(isFailure).length / recent.length > 0.5) aborted = "error storm: over half of the last 15 s failed";
    const list = phase.records.filter((r) => r.status !== undefined && r.status !== 429);
    if (phase.name.startsWith("step") && list.length >= 200 && list.filter(isFailure).length / list.length > 0.2) phase.cut = true;
  }

  let limit = null, passed = null;
  const base = (phase) => send(phase, pickCafe(-1));
  const flat = (rate) => [{ rate: () => rate, choose: base }];
  for (const step of s.steps) {
    if (aborted) break;
    await runPhase(`step ${step.rate}/s`, step.rate, step.seconds, flat(step.rate));
    // an earlier step's order may only now be known to be missing
    for (const phase of phases) {
      const why = verdict(phase, true);
      if (why) { limit = { step: phase.name, why }; break; }
    }
    if (limit) { log(`limit reached at ${limit.step}: ${limit.why}`); break; }
    passed = step.rate;
  }
  for (const step of s.recover) if (!aborted) await runPhase(`recover ${step.rate}/s`, step.rate, step.seconds, flat(step.rate));
  if (s.jump && !aborted) {
    const { from, to, ramp, hold } = s.jump;
    await runPhase(`jump ${from}->${to}/s`, to, ramp + hold, [{ rate: (t) => t >= ramp ? to : from + (to - from) * t / ramp, choose: base }]);
  }
  if (s.hot && !aborted) {
    const hotCafe = state.cafes.reduce((best, cafe) => cafe.weight > best.weight ? cafe : best);
    run.hot = hotCafe.i;
    await runPhase(`hot cafe ${s.hot.perMinute}/min`, s.hot.base, s.hot.seconds, [
      { rate: () => s.hot.base, choose: (phase) => send(phase, pickCafe(hotCafe.i)) }, { rate: () => s.hot.perMinute / 60, choose: (phase) => send(phase, hotCafe) }]);
  }

  // ---- the end: what is still on its way ----
  log(`draining ${s.drainS} s`);
  await sleep(s.drainS * 1000);
  run.stopping = true;
  cashiers.forEach((c) => c.stop());
  for (const record of records.values()) record.endLive?.();
  for (let shard = 0; shard < SHARDS; shard++) {
    const counts = await fetch(`${state.sinkOrigin}/stats/${state.sinkKey}/${shard}`).then((r) => r.json()).catch(() => null);
    if (counts) stats.sinkDrops += counts.dropped;
  }
  sinks.forEach((x) => x.close());

  const now = Date.now(), all = [...records.values()];
  for (const phase of phases) {
    const why = verdict(phase, true);
    if (why && !limit && phase.name.startsWith("step")) limit = { step: phase.name, why };
  }
  const bad = all.filter((r) => missingScreen(r, now, s.missingMs) || missingPush(r, now, s.missingMs) || duplicateScreen(r) || r.push.length > 1 || r.wrong.size);
  const kinds = (r) => [...(missingScreen(r, now, s.missingMs) ? ["missing_screen"] : []), ...(missingPush(r, now, s.missingMs) ? ["missing_push"] : []),
    ...(duplicateScreen(r) ? ["duplicate_screen"] : []), ...(r.push.length > 1 ? ["duplicate_push"] : []), ...(r.wrong.size ? ["wrong"] : [])];
  const hot = phases.find((p) => p.name.startsWith("hot"));
  return {
    profile: s.profile, cafes: state.cafes.length, started: new Date(started).toISOString(), minutes: round((now - started) / 60_000), orders: all.length, aborted,
    limit: limit ? { ...limit, lastPassedRate: passed } : { step: null, lastPassedRate: passed, why: "no planned step reached the limit" },
    dropped: [...dropped],
    phases: phases.map((p) => ({ name: p.name, plannedRate: p.planned, achievedRate: p.driver.sendRate, acceptedRate: round(p.records.filter((r) => r.accepted).length / p.driver.seconds),
      driver: p.driver, driverLimited: p.driver.loopLagP99Ms > 100 || p.driver.cpuPercent > 85 || p.driver.lateSendP99Ms > 500, ...summarise(p.records, now, s.missingMs) })),
    total: summarise(all, now, s.missingMs),
    ...(hot ? { hot: { hotCafe: summarise(hot.records.filter((r) => r.cafe.i === run.hot), now, s.missingMs), otherCafes: summarise(hot.records.filter((r) => r.cafe.i !== run.hot), now, s.missingMs) } } : {}),
    bad: bad.slice(0, 50).map((r) => ({ kinds: kinds(r), ...timeline(r) })), badCount: bad.length,
    stats,
  };
}
const round = (value) => Math.round(value * 10) / 10;

/** The driver's connection to one shard of the sink; opened again if it drops. */
function listen(url, onPush) {
  let socket, ping, closed = false, ready;
  const opened = new Promise((resolve, reject) => { ready = resolve; setTimeout(() => reject(new Error("the push sink did not answer")), 30_000).unref(); });
  const open = () => {
    socket = new WebSocket(url);
    socket.onopen = () => { ready(); ping = setInterval(() => socket.send("ping"), 30_000); };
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
