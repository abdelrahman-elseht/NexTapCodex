// The app's side of staff taps over the open connection (apps/owner/unrung/line.ts): when a tap goes over it, and that the
// request itself always goes out instead when the connection is not there, silent, closed or refused. The Worker's side is
// phase1-staff-line-runtime.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { counterCall, showingCashier } from "@/apps/owner/screens/counter/counter-api";
import { ANSWER_MS, createLine, GOT_MS, overLine } from "@/apps/owner/unrung/line";
import { connectLive } from "@/apps/owner/unrung/live";

const base = "/owner/businesses/b/pages/p/", tap = `${base}counter/orders/0d4b7c1e-2f3a-4b5c-8d6e-000000000001`;
type Fake = { sent: string[]; closed: boolean; readyState: number; onopen?: () => void; onmessage?: (event: { data: string }) => void; onclose?: (event: { code: number }) => void };
let sockets: Fake[], shown: () => void, screen: { visibilityState: string }, fetched: Array<[string, RequestInit]>, reply: () => Response;

/** The connection as useUnrung opens it, greeted by the Worker. */
function connected(greeting: Record<string, unknown> = { calls: true }) {
  const heard: unknown[] = [];
  const line = createLine(base, (message) => live.send(message));
  const live: ReturnType<typeof connectLive> = connectLive({ url: () => "wss://x", onMessage: (data) => heard.push(data), line });
  const socket = sockets.at(-1)!;
  socket.onopen!();
  socket.onmessage!({ data: JSON.stringify({ type: "hello", ...greeting, open: [] }) });
  const says = (message: Record<string, unknown>) => socket.onmessage!({ data: JSON.stringify(message) });
  const last = () => JSON.parse(socket.sent.at(-1)!.slice(5)) as { n: number; path: string; headers: Record<string, string>; body: string };
  return { live, socket, says, last, heard };
}
const calls = () => sockets.flatMap((socket) => socket.sent).filter((text) => text.startsWith("call "));

beforeEach(() => {
  vi.useFakeTimers();
  sockets = []; fetched = []; reply = () => Response.json({ from: "request" });
  screen = { visibilityState: "visible" };
  vi.stubGlobal("document", Object.assign(screen, { addEventListener: (_: string, run: () => void) => { shown = run; }, removeEventListener: () => undefined }));
  vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: () => undefined, removeEventListener: () => undefined });
  vi.stubGlobal("WebSocket", class { sent: string[] = []; closed = false; readyState = 1; constructor() { sockets.push(this as unknown as Fake); } send(text: string) { this.sent.push(text); } close() { this.closed = true; this.readyState = 3; } });
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => { fetched.push([path, init]); return reply(); });
});
afterEach(() => { showingCashier(false); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("staff taps over the open connection", () => {
  it("carries a cashier's Confirm with its body and headers, and reads the answer as the request's", async () => {
    const { live, says, last, heard } = connected();
    showingCashier(true);
    const answer = counterCall(tap, { action: "done", stamp: {} }, "POST", true);
    expect(last()).toEqual({ n: expect.any(Number), path: tap, headers: { "x-nextap-cashier": "1" }, body: JSON.stringify({ action: "done", stamp: {} }) });
    says({ type: "got", n: last().n });
    vi.advanceTimersByTime(GOT_MS * 3);
    says({ type: "answer", n: last().n, status: 200, headers: {}, body: "{\"stamp\":{\"ok\":true}}" });
    expect(await answer).toEqual({ ok: true, data: { stamp: { ok: true } } });
    const empty = counterCall(tap, { action: "done" });
    says({ type: "answer", n: last().n, status: 204, headers: {}, body: "" });
    expect(await empty).toEqual({ ok: true, data: {} });
    const refused = counterCall(tap, { action: "ready" });
    says({ type: "answer", n: last().n, status: 409, headers: {}, body: "{\"error\":\"order_not_confirmed\"}" });
    expect(await refused).toMatchObject({ ok: false, status: 409, error: "order_not_confirmed" });
    expect(fetched).toEqual([]);
    // the messages about taps are not orders
    expect(heard).toHaveLength(1);
    live.close();
  });

  it("sends the request itself for anything else, another page, a hidden app, or a Worker that takes no taps", async () => {
    const { live } = connected();
    const other = async (path: string, body?: unknown) => { fetched = []; await counterCall(path, body); expect(fetched, path).toHaveLength(1); };
    await other(`${base}counter/late-minutes`);
    await other(`${base}counter/orders/scan`, {});
    await other(`${base}counter/sign-out`, {});
    await other(tap.replace("/pages/p/", "/pages/q/"), { action: "done" });
    screen.visibilityState = "hidden";
    await other(tap, { action: "done" });
    screen.visibilityState = "visible";
    live.close();
    await other(tap, { action: "done" });
    const old = connected({});
    await other(tap, { action: "done" });
    expect(calls()).toEqual([]);
    old.live.close();
  });

  it("sends the request when the Worker says nothing in time, got it and never answered, or the connection closes", async () => {
    const { live, says, last, socket } = connected();
    const silent = counterCall(tap, { action: "done" });
    vi.advanceTimersByTime(GOT_MS);
    expect(await silent).toEqual({ ok: true, data: { from: "request" } });
    says({ type: "answer", n: last().n, status: 200, headers: {}, body: "{}" }); // too late: nobody waits
    const lost = counterCall(tap, { action: "done" });
    says({ type: "got", n: last().n });
    vi.advanceTimersByTime(ANSWER_MS);
    expect(await lost).toEqual({ ok: true, data: { from: "request" } });
    const dropped = counterCall(tap, { action: "done" });
    says({ type: "got", n: last().n });
    socket.onclose!({ code: 1006 });
    expect(await dropped).toEqual({ ok: true, data: { from: "request" } });
    expect(fetched).toHaveLength(3);
    // until it is open again
    await counterCall(tap, { action: "done" });
    expect(fetched).toHaveLength(4);
    live.close();
  });

  it("gives the request the last word on a refused sign-in or a fault of the Worker", async () => {
    for (const status of [401, 403, 423, 500, 503]) {
      const { live, says, last } = connected();
      fetched = [];
      const answer = counterCall(tap, { action: "done" });
      says({ type: "answer", n: last().n, status, headers: {}, body: "{\"error\":\"x\"}" });
      expect(await answer, String(status)).toEqual({ ok: true, data: { from: "request" } });
      expect(fetched).toHaveLength(1);
      // a refused sign-in is not tried on this connection again; a fault may have been that tap's alone
      const before = calls().length, next = counterCall(tap, { action: "check" });
      expect(calls().length - before, String(status)).toBe(status < 500 ? 0 : 1);
      if (status >= 500) says({ type: "answer", n: last().n, status: 200, headers: {}, body: "{}" });
      expect(await next).toMatchObject({ ok: true });
      live.close();
    }
  });

  it("stays open off screen until the tap is answered, and sends one the Worker has not got while it still can", async () => {
    const { live, says, last, socket } = connected();
    const taken = counterCall(tap, { action: "done" }, "POST", true);
    says({ type: "got", n: last().n });
    const unheard = counterCall(tap, { action: "ignore" }, "POST", true);
    screen.visibilityState = "hidden";
    shown();
    expect(fetched.map(([, init]) => [init.body, init.keepalive])).toEqual([["{\"action\":\"ignore\"}", true]]);
    expect(await unheard).toMatchObject({ ok: true });
    expect(socket.closed).toBe(false);
    says({ type: "answer", n: last().n - 1, status: 204, headers: {}, body: "" });
    expect(await taken).toEqual({ ok: true, data: {} });
    expect(socket.closed).toBe(true);
    live.close();
  });

  it("carries the owner app's revision fences, and hands back the Worker's", async () => {
    const { live, says, last } = connected();
    const path = `${base}loyalty/orders/0d4b7c1e-2f3a-4b5c-8d6e-000000000001/stamp`;
    const answer = overLine(path, { method: "POST", body: "{}", headers: new Headers({ "x-owner-grant-revision": "4", "content-type": "application/json" }) }, () => fetch(path));
    expect(last().headers).toEqual({ "x-owner-grant-revision": "4" });
    says({ type: "answer", n: last().n, status: 201, headers: { "x-owner-grant-revision": "5" }, body: "{}" });
    expect([(await answer).status, (await answer).headers.get("x-owner-grant-revision")]).toEqual([201, "5"]);
    live.close();
  });
});
