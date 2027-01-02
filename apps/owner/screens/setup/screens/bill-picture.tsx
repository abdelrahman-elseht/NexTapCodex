// Owns the picture on the "bill" screen: the guest's own order summary. The owner's page is drawn in the browser
// (browser-preview.ts) under the full-page demo's guard, its cart is filled with up to three of the owner's priced items,
// and everything but the summary is hidden. The guard keeps that cart in the picture's memory, never in this browser.
// When it cannot be shown (no priced item yet, or the page cannot be drawn here), `fallback` stands in. Excludes what
// the bill holds (the page's charges) and the questions under it.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DEMO_SANDBOX, demoGuarded } from "../../onboarding/demo-guard";
import { PAGE_PARTS } from "../../live-editor/picture/page-parts";
import { isolate } from "./part-picture";

const PHONE_WIDTH = 390;
const EVERY_MS = 150;
/** Long enough for a slow phone to load the cart; after it the plain bill is shown. */
const TRIES = 80;

type Product = { id: string; name: string; price: number; soldOut?: boolean; options: Array<{ label: string; required?: boolean; choices: Array<{ id: string }> }> };
type CartWindow = Window & { Cart?: { sync: () => void }; SiteCatalogData?: { embedded: () => { PRODUCTS: Product[] } } };

/** Puts up to three items in the picture's cart; false when the menu has none with a price. */
export function fillCart(win: CartWindow, pageId: string): boolean {
  const items = win.SiteCatalogData!.embedded().PRODUCTS.filter((product) => product.price > 0 && !product.soldOut).slice(0, 3);
  if (!items.length) return false;
  const lines = items.map((product) => ({ productId: product.id, name: product.name, quantity: 1, priceMinor: Math.round(product.price * 100),
    options: product.options.filter((group) => group.required && group.choices[0]).map((group) => ({ name: group.label, value: group.choices[0]!.id })) }));
  win.localStorage.setItem(`nextap:cart:${pageId}`, JSON.stringify({ updatedAt: Date.now(), lines }));
  win.Cart!.sync();
  return true;
}

/** Waits for the picture's cart to load, fills it and cuts the page to the summary; `done` gets null when it cannot. */
function prepare(doc: Document, done: (box: DOMRect | null) => void): () => void {
  let tries = 0, asked = false, filled = false, timer = 0;
  /** The amounts roll into place and the page may still be sliding: the cut is taken once it has stopped moving. */
  const settle = (summary: HTMLElement, last: string, round: number) => {
    timer = window.setTimeout(() => {
      const box = summary.getBoundingClientRect();
      const now = [box.x, box.y, box.width, box.height].map(Math.round).join();
      if ((now !== last && round < 12) || round < 2) settle(summary, now, round + 1); else done(box.width && box.height ? box : null);
    }, 200);
  };
  const step = () => {
    const win = doc.defaultView as CartWindow | null;
    // without the guard the cart would be written into this app's own storage
    if (!win || !demoGuarded(doc)) { done(null); return; }
    doc.getElementById("preloader")?.remove();
    doc.documentElement.removeAttribute("data-loading");
    const tab = doc.querySelector<HTMLElement>(PAGE_PARTS.cartTab);
    if (!asked && tab) { asked = true; tab.click(); }
    try {
      if (!filled && win.Cart && win.SiteCatalogData) {
        const pageId = (JSON.parse(doc.getElementById("nextap-site-data")?.textContent ?? "{}") as { catalog?: { pageId?: string } }).catalog?.pageId;
        if (!pageId || !fillCart(win, pageId)) { done(null); return; }
        filled = true;
      } else if (filled && doc.querySelector(`${PAGE_PARTS.bill} ${PAGE_PARTS.billRow}`)) {
        const summary = isolate(doc, PAGE_PARTS.bill);
        if (!summary) { done(null); return; }
        const style = doc.createElement("style");
        // the page's own screens are fixed and clip what they hold, which would hide the summary once the rest is gone
        style.textContent = ".app,.stage,.page,.cart-page,.cart-screen{position:static!important;overflow:visible!important;height:auto!important;max-height:none!important;flex:none!important}"
          + ".cart-confirm,.bill-note,.cart-status,.cart-group,.gl,.bill-grain,.tabbar{display:none!important}"
          // on the page the summary has no box of its own (its parts are laid out in the bill): here it is the bill's own paper
          + ".cart-summary{display:block!important;margin:0!important;padding:0 16px;background:var(--paper)}.bill-stub{position:static!important}"
          + ".cart-summary [data-tax]:not([hidden]){outline:2px solid #111;outline-offset:1px;border-radius:999px;padding-inline:8px}";
        doc.head.appendChild(style);
        settle(summary, "", 0);
        return;
      }
    } catch { done(null); return; }
    if (++tries > TRIES) { done(null); return; }
    timer = window.setTimeout(step, EVERY_MS);
  };
  step();
  return () => window.clearTimeout(timer);
}

type Box = { x: number; y: number; width: number; height: number };

function Frame({ html, width, shown, title, onReady }: { html: string; width: number; shown: boolean; title: string; onReady: (ratio: number | null) => void }) {
  const [box, setBox] = useState<Box | null>(null);
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);
  const scale = box && width ? width / box.width : 0;
  return (
    <iframe srcDoc={html} sandbox={DEMO_SANDBOX} title={title} tabIndex={-1} className="pointer-events-none absolute top-0 left-0 block border-0"
      style={{ width: PHONE_WIDTH, height: 1400, visibility: shown && box ? "visible" : "hidden", ...(box && scale ? { transformOrigin: "0 0", transform: `scale(${scale}) translate(${-box.x}px, ${-box.y}px)` } : {}) }}
      onLoad={(event) => {
        const doc = event.currentTarget.contentDocument;
        if (!doc) { onReady(null); return; }
        stop.current();
        stop.current = prepare(doc, (rect) => {
          if (rect) setBox({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
          onReady(rect ? rect.height / rect.width : null);
        });
      }} />
  );
}

/** The summary of the drawn page `html`. A change of the page draws a new frame, shown only once it is ready, so the
 *  picture never blinks. */
export function BillPicture({ html, label, fallback }: { html: string | null; label: string; fallback: ReactNode }) {
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [live, setLive] = useState<{ html: string; ratio: number } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const off = failed !== null && failed === html;
  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => setWidth(element.clientWidth));
    resize?.observe(element);
    return () => resize?.disconnect();
  }, [off]);
  if (off) return <>{fallback}</>;
  const frames = [...new Set([live?.html, html].filter((each): each is string => Boolean(each)))];
  return (
    <div ref={holder} dir="ltr" role="img" aria-label={label} data-bill-picture={live ? "ready" : "drawing"}
      className="relative w-full overflow-hidden rounded-2xl border bg-muted" style={{ height: live ? width * live.ratio : 200 }}>
      {frames.map((each) => (
        <Frame key={each} html={each} width={width} title={label} shown={live?.html === each}
          onReady={(ratio) => { if (ratio === null) { setLive(null); setFailed(each); } else setLive({ html: each, ratio }); }} />
      ))}
    </div>
  );
}
