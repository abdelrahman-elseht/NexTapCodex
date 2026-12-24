// The staff app's one live connection for orders that rang no phone: open only while the app is on screen, opened again with
// growing waits when it drops, and never polled. A waiting connection costs nothing (the Worker's object sleeps and answers
// "ping" by itself). Tested in tests/unit/owner-unrung.test.ts.

/** The Worker closes an older connection with this so the app signs in to it again: reconnect at once. */
export const REAUTHORIZE = 4001;
const PING_MS = 75_000;
const FIRST_WAIT_MS = 1_000;
const MAX_WAIT_MS = 60_000;
/** Refused over and over (signed out, plan changed): try rarely. */
const LONG_WAIT_MS = 5 * 60_000;

export function waitFor(attempt: number): number {
  return attempt > 8 ? LONG_WAIT_MS : Math.min(MAX_WAIT_MS, FIRST_WAIT_MS * 2 ** attempt);
}

export type Live = { send: (message: string) => void; close: () => void };

export function connectLive({ url, onMessage, onRefused }: {
  /** Read at each connect, so changed revision fences are used. */ url: () => string;
  onMessage: (data: unknown) => void;
  /** The connection closed without ever opening; called once until one opens again. */ onRefused?: () => void;
}): Live {
  let socket: WebSocket | null = null;
  let attempt = 0;
  let waiting = 0;
  let pinging = 0;
  let answered = true;
  let refused = false;
  let closed = false;
  const onScreen = () => document.visibilityState === "visible";

  const stop = () => {
    window.clearTimeout(waiting);
    window.clearInterval(pinging);
    const old = socket;
    socket = null;
    if (!old) return;
    old.onopen = old.onmessage = old.onclose = null;
    try { old.close(1000); } catch { /* already closing */ }
  };
  const retry = (wait: number) => { stop(); if (!closed && onScreen()) waiting = window.setTimeout(open, wait); };
  function open() {
    stop();
    if (closed || !onScreen()) return;
    let one: WebSocket;
    try { one = new WebSocket(url()); } catch { retry(waitFor(attempt++)); return; }
    let opened = false;
    socket = one;
    one.onopen = () => {
      opened = true;
      answered = true;
      // a phone's connection can die without saying so: an unanswered ping opens a new one
      pinging = window.setInterval(() => {
        if (!answered) { retry(0); return; }
        answered = false;
        one.send("ping");
      }, PING_MS);
    };
    one.onmessage = (event: MessageEvent) => {
      answered = true;
      // a message, not just an open socket, shows the Worker took this connection
      attempt = 0;
      refused = false;
      if (event.data !== "pong") onMessage(event.data);
    };
    one.onclose = (event: CloseEvent) => {
      if (event.code === REAUTHORIZE) { retry(0); return; }
      if (!opened && !refused) { refused = true; onRefused?.(); }
      retry(waitFor(attempt++));
    };
  }
  const shown = () => { if (onScreen()) { attempt = 0; open(); } else stop(); };
  const online = () => { attempt = 0; open(); };
  document.addEventListener("visibilitychange", shown);
  window.addEventListener("online", online);
  open();
  return {
    send: (message) => { if (socket?.readyState === 1) socket.send(message); },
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
