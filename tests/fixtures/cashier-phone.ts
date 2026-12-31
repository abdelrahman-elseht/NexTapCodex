// A cashier phone for the "can an order vanish?" tests, made of the app's own code where the phone decides: the service
// worker (apps/owner/public/pager-sw.js) keeps each order, the live connection (apps/owner/unrung/live.ts) reconnects, the
// orders missed meanwhile are fetched (unrung/catch-up.ts), and the New list is the cashier's (screens/counter/orders/tabs.ts).
// Stand-ins: IndexedDB, the browser's WebSocket, and the push service, which keeps each accepted push for its TTL. The message
// handling in `heard` mirrors unrung/use-unrung.ts; an answered or cancelled order's mark stands in for the cashier screen's
// check of it (unrung/cashier.tsx). `oldApp` is the app from before the catch-up.
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { vi } from "vitest";
import { keptSync, listAllKeptOrders, markKeptElsewhere, markKeptFromWorker } from "@/apps/owner/order-history/store";
import { buildTabs, collect } from "@/apps/owner/screens/counter/orders/tabs";
import { createCatchUp } from "@/apps/owner/unrung/catch-up";
import { connectLive, type Live } from "@/apps/owner/unrung/live";
import { readStaffMessage } from "@/apps/owner/unrung/state";
import { HOST, PAGE, PAGES, type Cafe, type PushRequest } from "./cafe-worker";

const swSource = readFileSync(new URL("../../apps/owner/public/pager-sw.js", import.meta.url), "utf8");
type Row = Record<string, unknown>;
type Req = { result?: unknown; onsuccess?: (e: unknown) => void; onerror?: (e: unknown) => void; onupgradeneeded?: () => void };

/** Only what keeping and listing orders asks of IndexedDB: one store keyed by `k`, indexed by `receivedAt`. */
function fakeIndexedDb() {
  const rows = new Map<string, Row>();
  let made = false;
  const sorted = () => [...rows.entries()].filter(([, row]) => row.receivedAt !== undefined).sort((a, b) => Number(a[1].receivedAt) - Number(b[1].receivedAt));
  function transaction() {
    let pending = 0, done = false;
    const tx: { oncomplete?: () => void; onerror?: () => void; onabort?: () => void; objectStore: () => unknown } = { objectStore: () => store };
    const request = (run: (req: Req) => void, clash = false): Req => {
      const req: Req = {};
      pending += 1;
      setTimeout(() => {
        pending -= 1;
        if (clash) req.onerror?.({ preventDefault: () => undefined, stopPropagation: () => undefined });
        else { run(req); req.onsuccess?.({ target: req }); }
        setTimeout(() => { if (!pending && !done) { done = true; tx.oncomplete?.(); } }, 0);
      }, 0);
      return req;
    };
    const put = (row: Row) => { rows.set(String(row.k), structuredClone(row)); };
    const store = {
      add: (row: Row) => request(() => put(row), rows.has(String(row.k))),
      put: (row: Row) => request(() => put(row)),
      get: (key: string) => request((req) => { req.result = rows.get(key); }),
      delete: (key: string) => request(() => { rows.delete(key); }),
      count: () => request((req) => { req.result = rows.size; }),
      // nothing here is old or many enough for the worker's clean-up to find a row
      index: () => ({ openKeyCursor: () => request((req) => { req.result = null; }), getAll: () => request((req) => { req.result = sorted().map(([, row]) => structuredClone(row)); }) }),
    };
    return tx;
  }
  const db = { createObjectStore: () => { made = true; return { createIndex: () => undefined }; }, transaction, close: () => undefined };
  return { open: () => { const req: Req = {}; setTimeout(() => { req.result = db; if (!made) req.onupgradeneeded?.(); req.onsuccess?.({ target: req }); }, 0); return req; } };
}

/** The phone's service worker over its own store. */
function serviceWorker(indexedDB: unknown) {
  const handlers: Record<string, (event: Record<string, unknown>) => void> = {};
  const self = { addEventListener: (name: string, handler: (event: Record<string, unknown>) => void) => { handlers[name] = handler; }, location: { origin: HOST },
    navigator: { language: "en-GB" }, indexedDB, registration: { getNotifications: async () => [], showNotification: async () => undefined },
    clients: { matchAll: async () => [], openWindow: async () => undefined } };
  runInNewContext(swSource, { self, caches: {}, URL, TextEncoder, btoa, Date, JSON, String, Array, Number, Math, Promise, Set, MessageChannel, setTimeout, clearTimeout, IDBKeyRange: { upperBound: (upper: number) => ({ upper }) } });
  const run = async (name: string, event: Record<string, unknown>) => {
    let work: Promise<unknown> = Promise.resolve();
    handlers[name]!({ ...event, waitUntil: (promise: Promise<unknown>) => { work = promise; } });
    await work;
  };
  return {
    push: (payload: unknown) => run("push", { data: { json: () => payload } }),
    keep: async (type: "nextap-live-order" | "nextap-held-order", payload: unknown) => {
      let reply: { kept?: boolean; ring?: { url?: string } } | undefined;
      await run("message", { data: { type, payload }, ports: [{ postMessage: (answer: { kept?: boolean; ring?: { url?: string } }) => { reply = answer; } }] });
      return reply?.kept === true ? reply : null;
    },
  };
}

type Kept = { endpoint: string; ttl: number; at: number; body: Buffer };

/** The push service and the server's clock. A push it accepted (201) waits here until the phone is back within its TTL. */
export function pushService() {
  const waiting: Kept[] = [];
  const service = {
    /** How every push is answered; "silent": no answer within the Worker's 3 s. */
    answer: 201 as number | "silent",
    /** How far the Worker's clock was moved on, in ms. */
    ahead: 0,
    ttls: [] as number[],
    now: () => Date.now() + service.ahead,
    outbound: async (request: PushRequest): Promise<Response> => {
      if (service.answer === "silent") { await new Promise((done) => setTimeout(done, 3_500)); return new Response(null, { status: 504 }); }
      if (service.answer >= 300) return new Response(null, { status: service.answer });
      const ttl = Number(request.headers.get("TTL"));
      service.ttls.push(ttl);
      waiting.push({ endpoint: request.url, ttl, at: service.now(), body: Buffer.from(await request.arrayBuffer()) });
      return new Response(null, { status: service.answer });
    },
    /** What the service still has for this phone now that it is reachable; expired pushes are gone. */
    take(endpoint: string): Buffer[] {
      const mine = waiting.filter((one) => one.endpoint === endpoint);
      for (const one of mine) waiting.splice(waiting.indexOf(one), 1);
      return mine.filter((one) => service.now() - one.at <= one.ttl * 1000).map((one) => one.body);
    },
  };
  return service;
}

type CafeSocket = { accept(): void; send(text: string): void; close(): void; addEventListener(type: string, handler: (event: { data: string; code: number }) => void): void };

/** The browser's WebSocket over the Worker. `dead`: the line died silently; nothing passes either way, no close event. */
class PhoneSocket {
  static phones = new Map<string, CashierPhone>();
  readyState = 0;
  dead = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  private real: CafeSocket | null = null;
  constructor(url: string) {
    const phone = PhoneSocket.phones.get(url)!;
    phone.sockets.push(this);
    void phone.cafe.miniflare.dispatchFetch(`${HOST}${PAGES}/counter/live${phone.oldApp ? "" : "?c=1"}`, { headers: { Upgrade: "websocket", ...phone.headers } }).then((answer) => {
      const real = this.real = answer.webSocket as unknown as CafeSocket;
      real.addEventListener("message", (event) => { if (this.dead) return; if (event.data === "pong") phone.pongs += 1; this.onmessage?.({ data: event.data }); });
      real.addEventListener("close", (event) => { this.readyState = 3; if (this.dead) return; phone.closes.push(event.code); this.onclose?.({ code: event.code }); });
      real.accept();
      this.readyState = 1;
      this.onopen?.();
    });
  }
  send(text: string) { if (!this.dead && this.readyState === 1) this.real?.send(text); }
  close() { if (!this.dead) this.real?.close(); }
}

/** The page globals apps/owner/unrung/live.ts uses, for an app that stays on screen. Undo with vi.unstubAllGlobals(). */
export function onScreen() {
  const listen = { addEventListener: () => undefined, removeEventListener: () => undefined };
  const shown = new Set<() => void>();
  const document = { visibilityState: "visible", addEventListener: (_: string, run: () => void) => shown.add(run), removeEventListener: (_: string, run: () => void) => shown.delete(run) };
  vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, ...listen });
  vi.stubGlobal("document", document);
  vi.stubGlobal("IDBKeyRange", { lowerBound: (lower: number) => ({ lower }) });
  vi.stubGlobal("WebSocket", PhoneSocket);
  /** The tab is hidden or shown again: the app's own connection code closes and opens. */
  return (visible: boolean) => { document.visibilityState = visible ? "visible" : "hidden"; for (const run of [...shown]) run(); };
}

export type Said = { type: string; id?: string };

export class CashierPhone {
  readonly idb = fakeIndexedDb();
  readonly sw = serviceWorker(this.idb);
  private readonly key = createECDH("prime256v1");
  private readonly auth = randomBytes(16);
  private readonly publicKey = this.key.generateKeys();
  readonly p256dh = this.publicKey.toString("base64url");
  readonly authText = this.auth.toString("base64url");
  sockets: PhoneSocket[] = [];
  closes: number[] = [];
  pongs = 0;
  /** Every message the app read off its connection. */
  said: Said[] = [];
  /** The orders the app was given to ring and list, in that order. */
  rung: string[] = [];
  /** What the app sent besides pings. */
  sent: string[] = [];
  private live: Live | null = null;
  private work: Promise<unknown> = Promise.resolve();

  private readonly catchUp = createCatchUp({
    send: (message) => this.send(message),
    look: (waiting) => { vi.stubGlobal("indexedDB", this.idb); return keptSync(PAGE, waiting); },
    keep: (order) => this.sw.keep("nextap-live-order", order),
    show: (rings) => { for (const ring of rings) this.ring(ring); },
  });

  constructor(readonly cafe: Cafe, private readonly name: string, readonly headers: Record<string, string>, readonly endpoint: string, readonly oldApp = false) {}

  private send(message: string): void { this.sent.push(message); this.live?.send(message); }
  private ring(ring: unknown): void { const id = /[0-9a-f-]{36}$/.exec((ring as { tag: string }).tag)![0]; if (!this.rung.includes(id)) this.rung.push(id); }

  /** The app comes on screen: one live connection, as the cashier's app opens it. Resolves once the Worker greeted it. */
  async open(): Promise<void> {
    const url = `wss://${this.name}/live`, from = this.said.length;
    PhoneSocket.phones.set(url, this);
    this.live?.close();
    this.live = connectLive({ url: () => url, onMessage: (data) => this.heard(data) });
    await this.until(() => this.said.slice(from).some((message) => message.type === "hello"));
    await this.sync();
  }
  close(): void { this.live?.close(); this.live = null; }
  /** The line dies with no word to the phone or the Worker. */
  lineDies(): void { for (const socket of this.sockets) socket.dead = true; this.close(); }

  private then(work: () => unknown): void { this.work = this.work.then(work); }
  private heard(data: unknown): void {
    const message = readStaffMessage(data);
    if (!message) return;
    this.said.push(message as Said);
    if (message.type === "hello" && message.waiting) { const ids = message.waiting.map((one) => one.id); this.then(() => this.catchUp.hello(ids)); }
    if (message.type === "missed") this.then(() => this.catchUp.missed(message.orders));
    if (message.type === "answered") this.settled(message.cancelled ? [] : [message.id], message.cancelled ? [message.id] : []);
    if (message.type === "settled") this.settled(message.answered, message.cancelled);
    if (message.type === "ring") this.then(async () => { const kept = await this.sw.keep("nextap-live-order", message.order); if (kept?.ring) this.ring(kept.ring); });
    if (message.type === "order") this.then(async () => { if (await this.sw.keep("nextap-held-order", message.order)) this.send(`saved ${message.id}`); });
  }
  private settled(answered: string[], cancelled: string[]): void {
    this.catchUp.answered([...answered, ...cancelled]);
    this.then(async () => {
      for (const id of answered) { vi.stubGlobal("indexedDB", this.idb); await markKeptElsewhere(id, Date.now(), true); }
      vi.stubGlobal("indexedDB", this.idb);
      if (cancelled.length) await markKeptFromWorker({ cancelled });
    });
  }

  async until(ready: () => boolean, ms = 10_000): Promise<void> {
    for (const end = Date.now() + ms; !ready(); await new Promise((done) => setTimeout(done, 5))) if (Date.now() > end) throw new Error(`${this.name}: waited ${ms} ms`);
  }
  /** Everything the Worker sent before now has arrived and is kept, and so has what the app then asked for: a "pong" comes
   * after all that was sent before its ping. */
  async sync(): Promise<void> {
    for (;;) {
      const seen = [this.said.length, this.sent.length];
      await this.until(() => this.sockets.at(-1)?.readyState === 1);
      const before = this.pongs;
      this.sockets.at(-1)!.send("ping");
      await this.until(() => this.pongs > before);
      await this.work;
      if (seen[0] === this.said.length && seen[1] === this.sent.length) return;
    }
  }

  /** The phone can be reached again: the push service hands over what it still has. Returns how many. */
  async receivePushes(service: ReturnType<typeof pushService>): Promise<number> {
    const bodies = service.take(this.endpoint);
    for (const body of bodies) await this.sw.push(this.decrypt(body));
    return bodies.length;
  }
  /** RFC 8291 (aes128gcm), the reverse of the Worker's domain/pager-crypto.ts. */
  private decrypt(body: Buffer): unknown {
    const salt = body.subarray(0, 16), server = body.subarray(21, 21 + body[20]!), sealed = body.subarray(21 + body[20]!);
    const derive = (ikm: Buffer, by: Buffer, info: Buffer, length: number) => Buffer.from(hkdfSync("sha256", ikm, by, info, length));
    const ikm = derive(this.key.computeSecret(server), this.auth, Buffer.concat([Buffer.from("WebPush: info\0"), this.publicKey, server]), 32);
    const open = createDecipheriv("aes-128-gcm", derive(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16), derive(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
    open.setAuthTag(sealed.subarray(-16));
    const plain = Buffer.concat([open.update(sealed.subarray(0, -16)), open.final()]);
    return JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString()) as unknown;
  }

  /** The cashier's New tab, from what this phone kept: each order's id and lines. */
  async newTab(): Promise<Array<{ id: string; items: string[] }>> {
    vi.stubGlobal("indexedDB", this.idb);
    const history = await listAllKeptOrders();
    return buildTabs(collect({ ring: [], handled: [], history, records: [], held: [], linked: null }), Date.now()).new
      .map((entry) => ({ id: entry.id!, items: (entry.order?.items ?? []).map((item) => `${item.q} ${item.n}`) }));
  }
}
