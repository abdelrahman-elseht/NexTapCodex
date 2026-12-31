// The driver's connections to the system: requests over a bounded keep-alive pool and counted WebSockets. It tells apart
// a failure to get a connection (the test machine's network) from an error or a silence after one (the system), and
// counts what is open.
import http from "node:http";
import https from "node:https";
import WebSocket from "ws";
import { seen } from "./why.mjs";
import { spent } from "./cost.mjs";

export const counters = { requests: 0, requestsNet: 0, socketOpens: 0, socketNet: 0, socketRefused: 0, reconnects: 0, staleRetries: 0, guestOverCap: 0, connectFailures: {} };
export const open = { cashier: 0, guest: 0, sink: 0 };
let pool = 30, peak = 0;
const agents = new Map();
const agentFor = (url) => {
  const key = url.origin;
  if (!agents.has(key)) agents.set(key, new (url.protocol === "https:" ? https : http).Agent({ keepAlive: true, maxSockets: pool, maxFreeSockets: pool }));
  return agents.get(key);
};
const count = (groups) => Object.values(groups).reduce((sum, list) => sum + list.length, 0);
export function openConnections() {
  let pooled = 0;
  for (const agent of agents.values()) pooled += count(agent.sockets) + count(agent.freeSockets);
  return pooled + open.cashier + open.guest + open.sink;
}
const sample = () => { peak = Math.max(peak, openConnections()); };
export function startCounting(poolSize) { pool = poolSize; setInterval(sample, 250).unref(); }
const copy = () => ({ ...counters, connectFailures: { ...counters.connectFailures } });
/** What happened since this was called: the counters' growth and the most connections open at once. */
export function window_() {
  const from = copy();
  peak = openConnections();
  return () => {
    sample();
    const to = copy(), out = { maxOpen: peak };
    for (const [key, value] of Object.entries(to)) if (typeof value === "number") out[key] = value - from[key];
    out.connectFailures = Object.fromEntries(Object.entries(to.connectFailures).map(([code, n]) => [code, n - (from.connectFailures[code] ?? 0)]).filter(([, n]) => n));
    return out;
  };
}
const failed = (code) => { counters.connectFailures[code] = (counters.connectFailures[code] ?? 0) + 1; };

/** Never rejects. { status, headers, text }, or { status: 0, net, error }: net true when no connection was had (or it was
 * cut before any answer), false when the answer did not come in time over a working connection. */
export function request(target, { method = "GET", headers = {}, body, timeoutMs = 15_000 } = {}, retried = false) {
  const url = new URL(target), secure = url.protocol === "https:";
  if (!retried) counters.requests++;
  return new Promise((resolve) => {
    let socket, connected = false, timedOut = false, done = false;
    const agent = agentFor(url);
    const req = (secure ? https : http).request(url, { method, agent, headers: { ...headers, ...(body === undefined ? {} : { "content-length": Buffer.byteLength(body) }) } });
    const finish = (value) => { if (done) return; done = true; clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => { timedOut = true; req.destroy(new Error("timeout")); }, timeoutMs);
    const fail = (error) => {
      if (done) return;
      // a kept-alive socket the other end had already closed: once again on a fresh one, and counted
      if (!retried && !timedOut && req.reusedSocket && ["ECONNRESET", "EPIPE"].includes(error.code)) {
        counters.staleRetries++; done = true; clearTimeout(timer);
        resolve(request(target, { method, headers, body, timeoutMs }, true));
        return;
      }
      // still waiting for a free socket of a working pool is the system being slow, not the network failing
      const waiting = !socket && Object.values(agent.sockets).flat().some((s) => !s.connecting);
      const net = timedOut ? !connected && !waiting : true;
      const code = timedOut ? (net ? "CONNECT_TIMEOUT" : "RESPONSE_TIMEOUT") : error.code ?? error.name;
      if (net) { counters.requestsNet++; failed(code); }
      finish({ status: 0, net, error: code });
    };
    req.on("socket", (s) => {
      socket = s;
      sample();
      if (!s.connecting) connected = true; else s.once(secure ? "secureConnect" : "connect", () => { connected = true; });
    });
    req.on("response", (response) => {
      let text = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { text += chunk; });
      response.on("end", () => finish({ status: response.statusCode, headers: response.headers, text }));
      response.on("error", () => finish({ status: response.statusCode, headers: response.headers, text }));
    });
    req.on("error", fail);
    req.end(body);
  });
}

/** A WebSocket counted while open. A failure to connect is counted by its code and left on `socket.netFailure`. */
export function openSocket(kind, url, protocols, headers) {
  // a refused upgrade's headers, read ahead of ws's own handling, which gives only the status
  const finishRequest = (req) => {
    if (kind !== "sink") req.prependListener("response", (res) => { seen("socket", res.statusCode, res.headers["x-lt-error"]); spent(res.headers["x-lt-cost"]); });
    req.end();
  };
  const socket = new WebSocket(url, protocols, { headers, handshakeTimeout: 15_000, finishRequest });
  let opened = false;
  if (kind !== "sink") counters.socketOpens++;
  open[kind]++;
  sample();
  socket.on("open", () => { opened = true; });
  socket.on("upgrade", (response) => spent(response.headers["x-lt-cost"]));
  socket.on("error", (error) => {
    if (opened || kind === "sink" || socket.netFailure || socket.refused) return;
    const answered = /Unexpected server response: (\d+)/.exec(error.message)?.[1];
    const tcp = socket._req?.socket;
    // given up while connected and waiting for the upgrade: the system's silence, not the network
    const code = answered ? null : error.code ?? (tcp && !tcp.connecting ? null : "CONNECT_TIMEOUT");
    if (code) { socket.netFailure = code; counters.socketNet++; failed(code); }
    else { socket.refused = answered ?? "no_answer"; counters.socketRefused++; }
  });
  socket.on("close", () => { open[kind]--; });
  return socket;
}
