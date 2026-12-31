// One simulated guest: sends an order as the public page does, then follows it as the page does (a live connection for most,
// status checks for the rest), and for a few cancels it. Each guest is a new phone with its own order cookie and address.
import { randomInt, randomUUID } from "node:crypto";
import { basket } from "./world.mjs";

const between = ([low, high]) => low + Math.random() * (high - low);
const FIRST = ["Ali", "Mona", "Omar", "Sara", "Nour", "Youssef", "Laila", "Hany"];
const digits = () => `010${String(randomInt(0, 100_000_000)).padStart(8, "0")}`;

export function makeOrder(run, cafe) {
  const roll = Math.random(), mode = roll < run.s.mix.table ? "dine_in" : roll < run.s.mix.table + run.s.mix.pickup ? "pickup" : "delivery";
  const { items, total } = basket(run.menu, Math.random);
  // a cafe with a real page gets names that tell its orders apart on screen
  const id = randomUUID(), name = run.guestName?.(cafe) ?? `${FIRST[randomInt(0, FIRST.length)]} ${randomInt(100, 1000)}`;
  let tableNumber;
  if (mode === "dine_in") {
    // a table with fewer than 3 orders waiting, as the book allows
    const busy = run.tables(cafe);
    for (let k = 0; k < 20; k++) { tableNumber = String(1 + randomInt(0, cafe.tables)); if ((busy.get(tableNumber) ?? 0) < 2) break; }
    busy.set(tableNumber, (busy.get(tableNumber) ?? 0) + 1);
  }
  const phone = mode !== "dine_in" || Math.random() < run.s.stampShare ? digits() : undefined;
  const body = { idempotencyKey: id, mode, ...(tableNumber ? { tableNumber } : {}), customerName: name, ...(phone ? { phone } : {}),
    ...(mode === "delivery" ? { details: `${randomInt(1, 90)} Test Street`, building: `Block ${randomInt(1, 20)}` } : {}),
    items, expectTotalMinor: total };
  const wifi = mode === "dine_in" && Math.random() < run.s.wifiShare;
  const ip = wifi ? `10.200.${cafe.i >> 8}.${cafe.i & 255}` : `10.${randomInt(1, 190)}.${randomInt(0, 256)}.${randomInt(1, 255)}`;
  return { id, mode, tableNumber, ip, body, expected: { table: tableNumber ?? "", mode, name, phone, total, items } };
}

async function post(run, order, path, body, cookie) {
  const sent = Date.now();
  try {
    const response = await fetch(`${run.staffOrigin}${path}`, { method: "POST", signal: AbortSignal.timeout(15_000), body: JSON.stringify(body),
      headers: { "content-type": "application/json", "x-lt-ip": order.ip, "x-lt-key": run.labKey, ...(cookie ? { cookie } : {}) } });
    const answer = await response.json().catch(() => null);
    return { status: response.status, body: answer, sent, at: Date.now(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
  } catch (error) { return { status: 0, body: { error: error.cause?.code ?? error.name }, sent, at: Date.now() }; }
}

/** Sends the order and writes what happened on its record. */
export async function sendOrder(run, record) {
  const { order, cafe } = record;
  const answer = await post(run, order, `/api/pager/${cafe.slug}?t=1&l=en`, order.body);
  record.tSend = answer.sent;
  record.tAccept = answer.at;
  record.status = answer.status;
  if (answer.status !== 202) {
    record.reason = answer.body?.reason ? `${answer.body.error}:${answer.body.reason}` : answer.body?.error ?? "no_answer";
    run.free(record);
    return;
  }
  record.accepted = true;
  record.unrung = answer.body?.unrung === true;
  record.cookie = answer.cookie;
  if (record.wantsCancel) setTimeout(() => void cancel(run, record), 300 + Math.random() * 1200);
  else if (Math.random() < run.s.liveShare) { record.live = true; setTimeout(() => watch(run, record), run.s.settleMs); }
  else setTimeout(() => void check(run, record, "early"), 2000 + Math.random() * 3000);
}

async function cancel(run, record) {
  record.tCancel = Date.now();
  const answer = await post(run, record.order, `/api/pager/${record.cafe.slug}/cancel`, { orderId: record.id }, record.cookie);
  record.cancelStatus = answer.status;
  if (answer.status === 200) { record.cancelled = true; run.free(record); }
}

/** A status check; `want` is what the page should read by now. */
export async function check(run, record, want) {
  const answer = await post(run, record.order, `/api/pager/${record.cafe.slug}/status`, { orderId: record.id }, record.cookie);
  if (answer.status === 429) { run.stats.checksLimited++; return; }
  if (answer.status !== 200) { record.problems.push(`status_check_${answer.status}`); return; }
  if (want === "confirmed") record.guestConfirmed = answer.body.state === "confirmed";
  if (want === "ready") record.guestReady = answer.body.ready !== undefined;
  if (want === "confirmed" && record.guestConfirmed) record.tGuestConfirmed ??= answer.at;
  if (want === "ready" && record.guestReady) record.tGuestReady ??= answer.at;
}

function watch(run, record) {
  if (run.stopping) return;
  record.tLiveStart = Date.now();
  let socket, pinging;
  const end = () => { clearInterval(pinging); clearTimeout(limit); try { socket.close(1000); } catch { /* closed */ } };
  const limit = setTimeout(() => { record.liveEnded = true; end(); }, run.liveForMs);
  try {
    socket = new WebSocket(`${run.staffOrigin.replace(/^http/, "ws")}/api/pager/${record.cafe.slug}/live`, { protocols: [record.id],
      headers: { "x-lt-ip": record.order.ip, "x-lt-key": run.labKey, ...(record.cookie ? { cookie: record.cookie } : {}) } });
  } catch { run.stats.guestSocketErrors++; return; }
  socket.onopen = () => { pinging = setInterval(() => socket.readyState === 1 && socket.send("ping"), 75_000); };
  socket.onmessage = (event) => {
    if (event.data === "pong") return;
    record.tLiveOpen ??= Date.now();
    let view;
    try { view = JSON.parse(event.data); } catch { return; }
    if (view.state === "confirmed") { record.tGuestConfirmed ??= Date.now(); record.guestConfirmed = true; }
    if (view.ready !== undefined) { record.tGuestReady ??= Date.now(); record.guestReady = true; end(); }
  };
  socket.onerror = () => { run.stats.guestSocketErrors++; };
  record.endLive = end;
}

export { between };
