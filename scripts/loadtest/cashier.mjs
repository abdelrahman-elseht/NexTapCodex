// One simulated cashier screen for one cafe: the real staff WebSocket route, kept as apps/owner/unrung/live.ts keeps it
// (ping every 20 s and replaced when nothing comes back in 8 s, given up after 10 s without opening, close code 4001 means
// open again at once, else growing waits), answering "saved" for a held order as state.ts does, and sending its taps over
// the same connection as line.ts does, with the plain request when the line says nothing in time.
import { counters, openSocket, request } from "./net.mjs";
import { seen } from "./why.mjs";
import { spent } from "./cost.mjs";

const PING_MS = 20_000, PONG_MS = 8_000, OPEN_MS = 10_000, GOT_MS = 1_500, ANSWER_MS = 10_000, REAUTHORIZE = 4001;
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
  }

  open() {
    this.drop();
    if (this.stopped) return;
    let socket;
    try {
      socket = openSocket("cashier", `${this.run.ownerOrigin.replace(/^http/, "ws")}${this.base}live`, [], { origin: this.run.ownerOrigin, cookie: this.cookie, "x-lt-key": this.run.labKey });
    } catch { this.retry(waitFor(this.attempt++)); return; }
    this.socket = socket;
    this.calls = false;
    this.overdue = setTimeout(() => { this.run.stats.openTimeouts++; this.retry(waitFor(this.attempt++)); }, OPEN_MS);
    socket.onopen = () => {
      clearTimeout(this.overdue);
      if (this.opens) counters.reconnects++;
      const gap = this.gaps.at(-1);
      if (gap && gap.to === undefined) gap.to = Date.now();
      this.conn = { n: ++this.opens, openedAt: Date.now(), ids: new Set() };
      this.pinging = setInterval(() => {
        clearTimeout(this.overdue);
        this.overdue = setTimeout(() => { this.run.stats.deadLines++; this.retry(0); }, PONG_MS);
        this.send("ping");
      }, PING_MS);
    };
    socket.onmessage = (event) => {
      clearTimeout(this.overdue);
      this.attempt = 0;
      if (event.data !== "pong") this.read(String(event.data));
    };
    socket.onclose = (event) => {
      if (event.code === REAUTHORIZE) { this.run.stats.reauthorized++; this.closed4001.push(Date.now()); this.retry(0); return; }
      this.run.stats.closes[event.code] = (this.run.stats.closes[event.code] ?? 0) + 1;
      this.retry(waitFor(this.attempt++));
    };
    socket.onerror = () => { /* onclose follows */ };
  }

  drop() {
    clearTimeout(this.again);
    clearInterval(this.pinging);
    clearTimeout(this.overdue);
    const old = this.socket;
    this.socket = null;
    if (!this.stopped && (!this.gaps.length || this.gaps.at(-1).to !== undefined)) this.gaps.push({ from: Date.now() });
    this.conn = null;
    if (!old) return;
    // the failure may be known already, or only after close() for a socket given up while connecting
    this.noted(old);
    old.on("close", () => this.noted(old));
    old.onopen = old.onmessage = old.onclose = null;
    try { old.close(1000); } catch { /* already closing */ }
    for (const n of [...this.waiting.keys()]) this.fallback(n);
  }
  noted(socket) { const gap = this.gaps.at(-1); if (socket.netFailure && gap && gap.to === undefined) gap.net = true; }
  /** Whether, at some time between the two, it was off and the test machine's network kept it off. */
  offline(from, to) { return this.gaps.some((gap) => gap.net && gap.from <= to && (gap.to ?? Infinity) >= from); }
  retry(wait) { this.drop(); if (!this.stopped) this.again = setTimeout(() => this.open(), wait); }
  stop() { this.stopped = true; this.drop(); }
  send(message) { if (this.socket?.readyState !== 1) return false; this.socket.send(message); return true; }

  read(data) {
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (message.type === "hello") this.calls = message.calls === true;
    else if (message.type === "ring" || message.type === "order") {
      if (message.type === "order") this.send(`saved ${message.id}`);
      if (this.conn) this.run.onOrder(this.cafe, message, this.conn);
    } else if (message.type === "answered") this.run.onAnswered(this.cafe, message);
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

  /** A tap on an order: { status, body, by: "line" | "request" }. */
  tap(orderId, body) {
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
