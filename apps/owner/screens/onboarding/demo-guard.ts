// Owns what makes the full-page demo do nothing real: a script put first in the drawn demo page, before any of the guest page's own
// scripts, which are never changed. No request but a read leaves it, nothing is stored on the phone, no link, call, WhatsApp, share,
// download or form goes anywhere; scrolling, tabs and the item window keep working. The frame's sandbox (DEMO_SANDBOX) adds no popups
// and no navigating the app. Excludes the demo's content (demo-page.ts) and the screen around it (template-preview.tsx).

export const DEMO_SANDBOX = "allow-scripts allow-same-origin allow-forms";

type Guarded = Window & { nextapDemoGuarded?: boolean };
/** Whether the guard ran to its end inside this loaded page. A demo where it did not (blocked inline script, an error) is taken away. */
export const demoGuarded = (doc: Document): boolean => (doc.defaultView as Guarded | null)?.nextapDemoGuarded === true;

/** Runs inside the drawn page. Kept as a function so tests run the very code the page gets; it must use nothing from outside itself. */
export function demoGuard(win: Window & typeof globalThis): void {
  const doc = win.document;
  const block = () => Promise.reject(new TypeError("the demo sends nothing"));
  const realFetch = win.fetch?.bind(win);
  win.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
    return method === "GET" && realFetch ? realFetch(input, init) : block();
  };
  try { Object.defineProperty(win.navigator, "sendBeacon", { configurable: true, value: () => true }); } catch { /* no beacon to stop */ }
  try { Object.defineProperty(win.navigator, "share", { configurable: true, value: () => Promise.resolve() }); } catch { /* no share sheet */ }
  const xhr = win.XMLHttpRequest?.prototype;
  if (xhr) {
    const open = xhr.open, send = xhr.send;
    const reads = new WeakSet<XMLHttpRequest>();
    xhr.open = function (this: XMLHttpRequest, method: string, ...rest: unknown[]) {
      if (method.toUpperCase() === "GET") reads.add(this); else reads.delete(this);
      return (open as (...args: unknown[]) => void).call(this, method, ...rest);
    } as typeof xhr.open;
    xhr.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) { if (reads.has(this)) (send as (value?: unknown) => void).call(this, body); };
  }
  // the cart and receipts keep what they keep in memory only, never in the owner app's storage
  for (const name of ["localStorage", "sessionStorage"] as const) {
    const kept = new Map<string, string>();
    const store = {
      getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, String(value)); },
      removeItem: (key: string) => { kept.delete(key); }, clear: () => kept.clear(), key: (index: number) => [...kept.keys()][index] ?? null,
      get length() { return kept.size; },
    };
    try { Object.defineProperty(win, name, { configurable: true, value: store }); } catch { /* storage is optional to the page */ }
  }
  // the order's WhatsApp link: going to "javascript:void 0" goes nowhere
  let order: object | undefined;
  Object.defineProperty(win, "SiteCartOrder", { configurable: true, get: () => order, set: (value: object) => { order = { ...value, whatsappUrl: () => "javascript:void 0" }; } });
  win.open = () => null;
  doc.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    // the Vodafone Cash button dials from its own script, so it never hears the tap
    if (target?.closest?.("#vf-dial")) { event.preventDefault(); event.stopPropagation(); return; }
    const link = target?.closest?.("a[href]");
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute("href") ?? "";
    // a jump within the page (a srcdoc page's "#x" would otherwise load the owner app inside the frame); a link that opens a window
    // (Wi-Fi) is left to the page's own script, since scrolling to its hidden window would push the page sideways
    if (link.hasAttribute?.("data-md-trigger") || link.hasAttribute?.("aria-haspopup")) return;
    if (href.length > 1 && href.startsWith("#")) doc.getElementById(href.slice(1))?.scrollIntoView({ behavior: "smooth" });
  }, true);
  doc.addEventListener("submit", (event) => event.preventDefault(), true);
  // last, so a guard that stopped half way is not counted
  (win as Guarded).nextapDemoGuarded = true;
}

/** The drawn page with the guard as the first thing in its head. */
export const withDemoGuard = (html: string): string => html.replace("<head>", () => `<head>\n<script>(${demoGuard.toString()})(window)</script>`);
