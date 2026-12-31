// The staff app's one live connection for orders that rang no phone: open only while the app is on screen, opened again with
// growing waits when it drops, and never polled. A waiting connection costs nothing (the Worker's object sleeps and answers
// "ping" by itself). A phone's connection can die without saying so, so on screen it is pinged often, and replaced when nothing
// comes back or when it does not open. A refused one (signed out, no right to this page's orders) is not tried again until the app is next
// shown or the network returns. Tested in tests/unit/owner-unrung.test.ts.

import type { Line } from "./line";

/** The Worker closes an older connection with this so the app signs in to it again: reconnect at once. */
export const REAUTHORIZE = 4001;
/** A ping this often and something back this soon: a dead line is noticed within half a minute. */
const PING_MS = 20_000;
const PONG_MS = 8_000;
/** A connection that has neither opened nor failed by then is given up. */
const OPEN_MS = 10_000;
const FIRST_WAIT_MS = 1_000;
const MAX_WAIT_MS = 60_000;
/** Failing over and over: try rarely. */
const LONG_WAIT_MS = 5 * 60_000;

export function waitFor(attempt: number): number {
  return attempt > 8 ? LONG_WAIT_MS : Math.min(MAX_WAIT_MS, FIRST_WAIT_MS * 2 ** attempt);
}

export type Live = { /** False when there is no open connection. */ send: (message: string) => boolean; close: () => void };

/** Whether this app may open the connection: `true`, `false` (refused), `"stale"` (the revision fences in the address are
 * old) or `undefined` (the Worker could not be asked). A WebSocket tells a page nothing about why it was refused, so the
 * same address is asked as a plain request: the Worker runs the same sign-in and page checks, then answers 426
 * (routes/order-live-staff.ts). A signed-out app behind Cloudflare Access is sent to its sign-in page instead. */
export async function askAccess(path: string): Promise<boolean | "stale" | undefined> {
  try {
    const response = await fetch(path, { credentials: "same-origin", redirect: "manual", cache: "no-store" });
    if (response.status === 426) return true;
    if (response.type === "opaqueredirect") return false;
    if (![401, 403, 404].includes(response.status)) return undefined;
    const body = await response.json().catch(() => null) as { error?: unknown } | null;
    return body?.error === "stale_revision" ? "stale" : false;
  } catch {
    return undefined;
  }
}

export function connectLive({ url, onMessage, mayConnect, line }: {
  /** Read at each connect, so changed revision fences are used. */ url: () => string;
  onMessage: (data: unknown) => void;
  /** Asked when a connection closes without ever opening, until it gets an answer; `false` stops the tries. */
  mayConnect?: () => Promise<boolean | undefined>;
  /** The staff's taps over this connection (line.ts): told of its messages and when it goes; it stays open off screen until the last is answered. */
  line?: Line;
}): Live {
  let socket: WebSocket | null = null;
  let attempt = 0;
  let waiting = 0;
  let pinging = 0;
  /** Runs out when the connection is not heard from in time; any message stops it. */
  let overdue = 0;
  let asked = false;
  let refused = false;
  let closed = false;
  const onScreen = () => document.visibilityState === "visible";

  const stop = () => {
    window.clearTimeout(waiting);
    window.clearInterval(pinging);
    window.clearTimeout(overdue);
    const old = socket;
    socket = null;
    if (!old) return;
    old.onopen = old.onmessage = old.onclose = null;
    try { old.close(1000); } catch { /* already closing */ }
    line?.down();
  };
  const retry = (wait: number) => { stop(); if (!closed && onScreen()) waiting = window.setTimeout(open, wait); };
  const ping = () => {
    window.clearTimeout(overdue);
    overdue = window.setTimeout(() => retry(0), PONG_MS);
    if (socket?.readyState === 1) socket.send("ping");
  };
  const ask = () => {
    if (!mayConnect || asked) return;
    asked = true;
    void mayConnect().then((may) => {
      if (may === undefined) asked = false; // no answer: asked again at the next failure
      else if (!may && asked) { refused = true; stop(); }
    });
  };
  function open() {
    stop();
    if (closed || refused || !onScreen()) return;
    let one: WebSocket;
    try { one = new WebSocket(url()); } catch { retry(waitFor(attempt++)); return; }
    let opened = false;
    socket = one;
    overdue = window.setTimeout(() => retry(waitFor(attempt++)), OPEN_MS);
    one.onopen = () => {
      opened = true;
      window.clearTimeout(overdue);
      pinging = window.setInterval(ping, PING_MS);
    };
    one.onmessage = (event: MessageEvent) => {
      window.clearTimeout(overdue);
      // a message, not just an open socket, shows the Worker took this connection
      attempt = 0;
      asked = false;
      if (event.data === "pong") return;
      if (!line?.read(event.data)) onMessage(event.data);
      else if (!onScreen() && !line.busy()) stop();
    };
    one.onclose = (event: CloseEvent) => {
      if (event.code === REAUTHORIZE) { retry(0); return; }
      retry(waitFor(attempt++));
      if (!opened) ask();
    };
  }
  // the app is shown again, or the network is back: one fresh try, whatever the last answer was
  const again = () => { attempt = 0; asked = false; refused = false; open(); };
  const shown = () => {
    // back on screen: a new connection; one with a tap in flight is kept only if it answers, else the tap goes as a request
    if (onScreen()) { if (line?.busy()) ping(); else again(); return; }
    line?.hidden();
    if (!line?.busy()) stop();
  };
  const online = () => again();
  document.addEventListener("visibilitychange", shown);
  window.addEventListener("online", online);
  open();
  return {
    send: (message) => { if (socket?.readyState !== 1) return false; socket.send(message); return true; },
    close: () => {
      closed = true;
      document.removeEventListener("visibilitychange", shown);
      window.removeEventListener("online", online);
      stop();
    },
  };
}

/** `wss://` (or `ws://` on a local machine) on the app's own origin. */
export const socketUrl = (path: string): string => `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}${path}`;
