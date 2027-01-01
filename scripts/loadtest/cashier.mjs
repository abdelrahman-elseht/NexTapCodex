// One simulated cashier screen for one cafe: the real staff WebSocket route, kept as apps/owner/unrung/live.ts keeps it
// (ping every 20 s and replaced when nothing comes back in 8 s, given up after 10 s without opening, close code 4001 means
// open again at once, else growing waits), answering "saved" for a held order as state.ts does, and sending its taps over
// the same connection as line.ts does, with the plain request when the line says nothing in time. It connects with `?c=1`
// and catches up as apps/owner/unrung/catch-up.ts does, and remembers the orders it holds across reconnects, as a phone does.
import { counters, openSocket, request } from "./net.mjs";
import { seen } from "./why.mjs";
import { spent } from "./cost.mjs";

const PING_MS = 20_000, PONG_MS = 8_000, OPEN_MS = 10_000, GOT_MS = 1_500, ANSWER_MS = 10_000, REAUTHORIZE = 4001;
// as the app: orders one "want" asks for, ids one "check" asks about, and orders its ring list keeps (counter-ring/store.ts)
const WANT_AT_ONCE = 10, CHECK_AT_ONCE = 100, LISTED_MAX = 50;
const seconds = (ms) => `${Math.round(ms / 100) / 10} s`;
const waitFor = (attempt) => attempt > 8 ? 300_000 : Math.min(60_000, 1_000 * 2 ** attempt);

export class Cashier {
  /** `run`: { labKey, ownerOrigin, onOrder(cafe, message, conn), onAnswered(cafe, message), stats } */
  constructor(cafe, run) {
    this.cafe = cafe;
    this.run = run;
    this.base = `/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}/counter/`;
    this.cookie = `__Host-nextap_owner_session=${cafe.session}; nextap_counter=${cafe.counter}`;
    this.attempt = 0;
    this.socket = null;
    this.conn = null;
    this.opens = 0;
    this.closed4001 = [];
    // when it was without a connection, and whether the test machine's network kept it from getting one back
    this.gaps = [];
    this.waiting = new Map();
    this.n = 0;
    // what the phone keeps: every order it has, and of those the ones still new, oldest first
    this.held = new Set();
    this.fresh = new Set();
    this.queue = [];
    // for a loss: each connection, and which orders the Worker named and this screen asked for
    this.links = [];
    this.named = new Set();
    this.asked = new Set();
  }

  open() {
    this.drop();
    if (this.stopped || this.blocked) return;
    let socket;
    try {
      socket = openSocket("cashier", `${this.run.ownerOrigin.replace(/^http/, "ws")}${this.base}live?c=1`, [], { origin: this.run.ownerOrigin, cookie: this.cookie, "x-lt-key": this.run.labKey });
    } catch { this.retry(waitFor(this.attempt++)); return; }
    this.socket = socket;
    this.calls = false;
    this.overdue = setTimeout(() => { this.run.stats.openTimeouts++; this.retry(waitFor(this.attempt++), "did not open in time"); }, OPEN_MS);
    socket.onopen = () => {
      clearTimeout(this.overdue);
      if (this.opens) counters.reconnects++;
      const gap = this.gaps.at(-1);
      if (gap && gap.to === undefined) gap.to = Date.now();
      const before = this.links.at(-1);
      this.conn = { n: ++this.opens, openedAt: Date.now(), ids: new Set(), after: !before ? "first" : before.why === "4001" ? "4001" : "lost" };
      this.links.push({ n: this.opens, from: this.conn.openedAt });
      this.pinging = setInterval(() => {
        clearTimeout(this.overdue);
        this.overdue = setTimeout(() => { this.run.stats.deadLines++; this.retry(0, "no answer to a ping"); }, PONG_MS);
        this.send("ping");
      }, PING_MS);
    };
    socket.onmessage = (event) => {
      clearTimeout(this.overdue);
      this.attempt = 0;
      if (event.data !== "pong") this.read(String(event.data));
    };
    socket.onclose = (event) => {
      if (event.code === REAUTHORIZE) { this.run.stats.reauthorized++; this.closed4001.push(Date.now()); this.retry(0, "4001"); return; }
      this.run.stats.closes[event.code] = (this.run.stats.closes[event.code] ?? 0) + 1;
      this.retry(waitFor(this.attempt++), `close ${event.code}`);
    };
    socket.onerror = () => { /* onclose follows */ };
  }

  drop(why, hard) {
    clearTimeout(this.again);
    clearInterval(this.pinging);
    clearTimeout(this.overdue);
    const old = this.socket;
    this.socket = null;
    if (!this.stopped && (!this.gaps.length || this.gaps.at(-1).to !== undefined)) this.gaps.push({ from: Date.now() });
    this.conn = null;
    const link = this.links.at(-1);
    if (link && link.to === undefined) Object.assign(link, { to: Date.now(), why: why ?? "dropped" });
    if (!old) return;
    // the failure may be known already, or only after close() for a socket given up while connecting
    this.noted(old);
    old.on("close", () => this.noted(old));
    old.onopen = old.onmessage = old.onclose = null;
    try { if (hard) old.terminate(); else old.close(1000); } catch { /* already closing */ }
    for (const n of [...this.waiting.keys()]) this.fallback(n);
  }
  noted(socket) { const gap = this.gaps.at(-1); if (socket.netFailure && gap && gap.to === undefined) gap.net = true; }
  /** Whether, at some time between the two, it was off and the test machine's network kept it off. */
  offline(from, to) { return this.gaps.some((gap) => gap.net && gap.from <= to && (gap.to ?? Infinity) >= from); }
  retry(wait, why) { this.drop(why); if (!this.stopped) this.again = setTimeout(() => this.open(), wait); }
  stop() { this.stopped = true; this.drop("run over"); }
  /** LT_AWAY (debug): the phone loses its connection without a goodbye and is back after `ms`. */
  away(ms) {
    this.blocked = true;
    this.drop("away on purpose", true);
    this.again = setTimeout(() => { this.blocked = false; this.open(); }, ms);
  }
  /** Whether it got a connection after `at`. */
  back(at) { return this.links.some((link) => link.from > at); }
  /** In words, how its connection stood when an order was sent at `at`, and what happened since. */
  stood(at, id) {
    const link = this.links.findLast((one) => one.from <= at), later = this.links.filter((one) => one.from > at);
    const then = !link ? "never connected before it" : link.to === undefined || link.to > at
      ? `open (connection ${link.n}, ${seconds(at - link.from)} old${link.to === undefined ? "" : `, ended ${seconds(link.to - at)} later: ${link.why}`})`
      : `down for ${seconds(at - link.to)}: ${link.why}`;
    return `${then}; ${later.length ? `connected again ${later.length} time(s), first ${seconds(later[0].from - at)} after` : "no new connection after"}; `
      + `named by the Worker: ${this.named.has(id) ? "yes" : "no"}, asked for: ${this.asked.has(id) ? "yes" : "no"}`;
  }
  send(message) { if (this.socket?.readyState !== 1) return false; this.socket.send(message); return true; }

  read(data) {
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (message.type === "hello") { this.calls = message.calls === true; if (message.waiting) this.catchUp(message.waiting.map((one) => one.id)); }
    else if (message.type === "ring" || message.type === "order") {
      if (message.type === "order") this.send(`saved ${message.id}`);
      this.took(message);
    } else if (message.type === "missed") {
      for (const one of message.orders) this.took({ type: "missed", id: one.id, order: one.order });
      this.ask();
    } else if (message.type === "settled") { for (const id of [...message.answered, ...message.cancelled]) this.fresh.delete(id); }
    else if (message.type === "answered") { this.fresh.delete(message.id); this.run.onAnswered(this.cafe, message); }
    else if (message.type === "got") {
      const one = this.waiting.get(message.n);
      if (one) { clearTimeout(one.timer); one.timer = setTimeout(() => this.fallback(message.n), ANSWER_MS); }
    } else if (message.type === "answer") {
      const one = this.waiting.get(message.n);
      if (!one) return;
      // the order book object ran it: why is in the answer (lab-entry.ts)
      seen(one.op, message.status, parse(message.body)?.lt);
      spent(parse(message.body)?.ltc);
      if ([401, 403, 423].includes(message.status) || message.status >= 500) { this.fallback(message.n); return; }
      this.waiting.delete(message.n);
      clearTimeout(one.timer);
      one.done({ status: message.status, body: parse(message.body), by: "line" });
    }
  }

  /** An order reached the phone: kept by its id. The app rings an order it has again only when it is still new and has
   * dropped off its ring list (counter-ring/store.ts); content held for a screen (`order`) rings nothing of its own. */
  took(message) {
    if (!this.conn) return;
    const { id } = message, again = message.type !== "order" && this.fresh.has(id) && ![...this.fresh].slice(-LISTED_MAX).includes(id);
    if (!this.held.has(id)) { this.held.add(id); this.fresh.add(id); }
    this.run.onOrder(this.cafe, message, this.conn, again);
  }
  /** The Worker's list of waiting orders not sent on this connection: ask for those not held, and how those shown as new stand. */
  catchUp(waiting) {
    const named = new Set(waiting), stale = [...this.fresh].filter((id) => !named.has(id));
    for (const id of named) this.named.add(id);
    if (this.run.s.catchUp === false) return;
    for (let at = 0; at < stale.length; at += CHECK_AT_ONCE) this.send(`check ${stale.slice(at, at + CHECK_AT_ONCE).join(" ")}`);
    this.queue = waiting.filter((id) => !this.held.has(id));
    this.ask();
  }
  ask() {
    if (!this.queue.length) return;
    const part = this.queue.splice(0, WANT_AT_ONCE);
    for (const id of part) this.asked.add(id);
    this.send(`want ${part.join(" ")}`);
  }

  /** A tap on an order: { status, body, by: "line" | "request" }. */
  async tap(orderId, body) {
    const answer = await this.sendTap(orderId, body);
    if (answer.status === 200 || answer.status === 204) this.fresh.delete(orderId);
    return answer;
  }
  sendTap(orderId, body) {
    const path = `${this.base}orders/${orderId}`, op = body.action === "done" ? "confirm" : body.action;
    return new Promise((done) => {
      const n = ++this.n;
      const request = () => this.request(path, body, op).then(done);
      // `lt` tells the lab's order book this tap is the run's own (lab-entry.ts); the app reads only the other fields
      if (!this.calls || !this.send(`call ${JSON.stringify({ n, path, headers: { "x-nextap-cashier": "1" }, body: JSON.stringify(body), lt: this.run.labKey })}`)) { void request(); return; }
      this.waiting.set(n, { done, request, op, timer: setTimeout(() => this.fallback(n), GOT_MS) });
    });
  }
  fallback(n) {
    const one = this.waiting.get(n);
    if (!one) return;
    this.waiting.delete(n);
    clearTimeout(one.timer);
    this.run.stats.lineFallbacks++;
    void one.request();
  }
  async request(path, body, op) {
    const response = await request(this.run.ownerOrigin + path, { method: "POST", body: JSON.stringify(body),
      headers: { "content-type": "application/json", origin: this.run.ownerOrigin, "sec-fetch-site": "same-origin", cookie: this.cookie, "x-nextap-cashier": "1", "x-lt-key": this.run.labKey } });
    if (!response.status) return { status: 0, net: response.net, body: { error: response.error }, by: "request" };
    seen(op, response.status, response.headers["x-lt-error"]);
    spent(response.headers["x-lt-cost"]);
    return { status: response.status, body: parse(response.text), by: "request" };
  }
}
const parse = (text) => { try { return text ? JSON.parse(text) : null; } catch { return null; } };
