// Sends staff's order taps (Confirm, Ignore, Ready, the check as a card opens, Cancel, the order's stamps) over the connection
// that is open anyway for unrung orders (live.ts), in place of a request each: quicker, as nothing new is set up, and nearly
// free. It is only ever a faster way to send the same request: whenever the connection is not there, says nothing in time or
// closes, or the Worker refuses the tap's sign-in or fails, the request goes out as it always did, and the Worker answers a tap
// it already took as it answers any repeat ("already", or the same stamp for the same key). The Worker's side is
// order-book-staff-calls.ts. Tested in tests/unit/owner-line.test.ts.

type Send = () => Promise<Response>;
type Waiting = { got: boolean; timer: number; settle: (answer: Promise<Response> | Response) => void; instead: Send };
export type Line = {
  /** A message of the connection; true when it was about a tap. */ read: (data: unknown) => boolean;
  /** The app went off screen: a tap the Worker has not said it got leaves as a request while it still can. */ hidden: () => void;
  /** The connection is gone: taps still waiting go out as requests. */ down: () => void;
  /** Taps the Worker has and has not answered yet. */ busy: () => boolean;
};

/** No "got" this long after a tap: the connection is dead or slow, and the request goes out instead. */
export const GOT_MS = 1_500;
/** And no answer this long after "got": the connection died without saying so. */
export const ANSWER_MS = 10_000;
const MAX_BODY = 12_000;
const TAP = /^\/owner\/businesses\/[^/?#]+\/pages\/[^/?#]+\/(?:counter|pager|loyalty)\/orders\/[0-9a-f-]{36}(?:\/(?:cancel|stamp|undo-stamp|stamp-group))?$/;
const HEADER = /^(x-owner-[a-z-]+-revision|x-nextap-cashier)$/;
/** The sign-in may be newer than the connection's, or the fault the connection's own: the request itself has the last word. */
const askAgain = (status: number) => status === 401 || status === 403 || status === 423 || status >= 500;

let current: { base: string; call: (path: string, init: RequestInit, instead: Send) => Promise<Response> } | null = null;
let count = 0;

/** The line over one connection. `base`: the address its page's taps begin with, `/owner/businesses/:b/pages/:p/`. */
export function createLine(base: string, send: (message: string) => boolean): Line {
  const waiting = new Map<number, Waiting>();
  const finish = (n: number, answer: (one: Waiting) => Promise<Response> | Response) => {
    const one = waiting.get(n);
    if (!one) return;
    waiting.delete(n);
    window.clearTimeout(one.timer);
    one.settle(answer(one));
  };
  const instead = (n: number) => finish(n, (one) => one.instead());
  const me = {
    base,
    call: (path: string, init: RequestInit, otherwise: Send) => {
      const n = ++count, headers: Record<string, string> = {};
      new Headers(init.headers).forEach((value, name) => { if (HEADER.test(name)) headers[name] = value; });
      if (!send(`call ${JSON.stringify({ n, path, headers, body: init.body })}`)) return otherwise();
      return new Promise<Response>((settle) => { waiting.set(n, { got: false, settle, instead: otherwise, timer: window.setTimeout(() => instead(n), GOT_MS) }); });
    },
  };
  return {
    read: (data) => {
      if (typeof data !== "string") return false;
      // the greeting of a connection that may carry taps; it is read by state.ts as well
      if (data.startsWith('{"type":"hello"')) { if ((JSON.parse(data) as { calls?: unknown }).calls === true) current = me; return false; }
      if (!data.startsWith('{"type":"got"') && !data.startsWith('{"type":"answer",')) return false;
      const { type, n, status, headers, body } = JSON.parse(data) as { type: string; n: number; status: number; headers: Record<string, string>; body: string };
      const one = waiting.get(n);
      if (!one) return true;
      if (type === "got") { one.got = true; window.clearTimeout(one.timer); one.timer = window.setTimeout(() => instead(n), ANSWER_MS); return true; }
      if (askAgain(status)) {
        // a connection whose sign-in is refused carries no more taps; the next one is checked again
        if (status < 500 && current === me) current = null;
        instead(n);
      }
      else finish(n, () => new Response([204, 205, 304].includes(status) ? null : body, { status, headers: { "content-type": "application/json", ...headers } }));
      return true;
    },
    hidden: () => { for (const [n, one] of waiting) if (!one.got) instead(n); },
    down: () => { if (current === me) current = null; for (const n of [...waiting.keys()]) instead(n); },
    busy: () => waiting.size > 0,
  };
}

/** A tap over the open connection when it can go there, otherwise `instead`, the request itself. */
export function overLine(input: RequestInfo | URL, init: RequestInit | undefined, instead: Send): Promise<Response> {
  if (!current || typeof input !== "string" || init?.method !== "POST" || typeof init.body !== "string" || init.body.length > MAX_BODY ||
    !input.startsWith(current.base) || !TAP.test(input) || document.visibilityState === "hidden") return instead();
  return current.call(input, init, instead);
}
