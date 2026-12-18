// Owns the waiter scan page (`/b/<slug>/waiter`, tier 2 and up, entitlements.ts waiterScan): an open link with no sign-in,
// in the café's own name, logo and colours, where a waiter scans the order code a guest's cart shows for a table order
// (cart.js -> group-cart.js SiteWaiterCode, "NXO2:"/"NXO1:"). The code carries item names, quantities and choices, the
// table, name, number and note; the waiter's phone prices them from the live page's own menu (the same site data block,
// copied from the live HTML) with the cart's own scripts (catalog-data.js, profile-cart-routing.js, cart-order.js at the
// live page's hashed names), so a code never carries a price and costs no server work. The list of today's orders, the
// cashier hand-off (the same code shown again, or WhatsApp to the cashier's number) and the scanner live in
// public/profile-assets/waiter.js, which loads only here. Written to the static host with the page
// (domain/public-static-host.ts) when the live page's data says `waiter: 1`; the route is routes/waiter-page.ts.
// Its CSP is a <meta> with its one style's hash, because R2 cannot send headers; it has no inline script.
import { escapeHtml } from "../profile-view-model";
import type { FreeItemPage } from "../../domain/loyalty-guest";
import { siteImageSrc } from "./site-profile-helpers";
import { sitePageColor } from "./site-page-color";
import { qrStops, readablePair } from "../../domain/palette-colors";
import { pageAssetMap } from "../../domain/publication-site-assets";

const QR_SCRIPT = "/profile-assets/site/assets/vendor/gold-qr-swarm.js";
export const WAITER_SCRIPT = "/profile-assets/waiter.js";
const FALLBACK_SECONDARY = "#c9a34e";
/** The cart scripts the page needs, by their plain names (the live page's asset map gives their hashed names). */
const CART_SCRIPTS = ["/profile-assets/profile-cart-routing.js", "/profile-assets/site/catalog-data.js", "/profile-assets/site/cart-order.js"] as const;
/** The guest page's service worker sign-up, at the name the live page itself loads it by (published pages only hold the
 *  hashed copy), so the waiter page and its scripts open offline too (job 7 product call 9; public/sw.js keeps the page
 *  as it keeps the café's own page, without the menu photos). */
const SW_REGISTER = /<script src="(\/profile-assets\/site\/sw-register(?:\.[a-f0-9]{16})?\.js)"/;
const scriptPath = /^\/profile-assets\/[A-Za-z0-9._/-]+\.js$/;

const COPY = {
  en: { title: "Table orders", only: "For staff. Scan the order code on a guest's phone to see the order and its total.",
    scan: "Scan order code", open: "Open", done: "Done", empty: "No orders yet today." },
  ar: { title: "طلبات الطاولات", only: "للفريق. امسح كود الطلب من هاتف الضيف لترى الطلب وإجماليه.",
    scan: "امسح كود الطلب", open: "مفتوحة", done: "تمت", empty: "لا توجد طلبات اليوم بعد." },
} as const;

const STYLE = `
*{box-sizing:border-box}html,body{margin:0}
body{min-height:100dvh;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Tahoma,sans-serif;color:#1d1b1a;background:#f4f1ee}
[dir=rtl] body{font-family:Tajawal,system-ui,Tahoma,sans-serif}
header{background:var(--primary);color:#fff;padding:16px 16px 20px}
.brand{display:flex;align-items:center;gap:10px}
.logo{width:40px;height:40px;border-radius:50%;object-fit:cover;background:var(--secondary);display:grid;place-items:center;color:#fff;font-weight:700}
.name{font-weight:700;overflow-wrap:anywhere}
h1{margin:12px 0 2px;font-size:22px}
.only{margin:0;font-size:14px;opacity:.85}
main{padding:12px;max-width:560px;margin:0 auto}
button,.btn{display:block;width:100%;padding:12px;border-radius:12px;border:1px solid var(--primary);background:#fff;color:var(--primary);font:600 15px/1.2 inherit;text-align:center;text-decoration:none;cursor:pointer}
.main{background:var(--primary);color:#fff;border-color:transparent;font-size:17px;padding:16px}
h2{font-size:15px;margin:20px 4px 8px;color:#5b5552}
.order{background:#fff;border-radius:16px;padding:14px;margin:0 0 10px;box-shadow:0 2px 10px rgb(0 0 0/.06)}
.order.is-done{opacity:.7}
.top{display:flex;justify-content:space-between;gap:8px;font-weight:700}
.who,.note,.miss,.small{margin:4px 0 0;font-size:14px;color:#5b5552}
.miss{color:#a12c2c}
.lines{margin:8px 0;padding:0;list-style:none}
.lines li{display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-top:1px solid #eee}
.lines small{display:block;color:#6b6562}
.lines li>span:first-child{min-width:0;overflow-wrap:break-word}
.sum{display:flex;justify-content:space-between;font-size:14px;color:#5b5552}
.total{display:flex;justify-content:space-between;font-weight:700;margin-top:4px}
.acts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}
.acts .wide{grid-column:1/-1}
.empty{text-align:center;color:#6b6562;padding:16px}
dialog{border:0;border-radius:20px;padding:18px 14px;width:calc(100% - 24px);max-width:420px;text-align:center}
dialog::backdrop{background:rgb(0 0 0/.45)}
dialog video{display:block;width:100%;border-radius:12px;margin:10px 0}
dialog button{margin-top:10px}
.qr{display:grid;place-items:center;margin:10px auto;padding:12px;background:#fff;border-radius:16px;border:2px solid var(--secondary);width:fit-content}
.qr canvas{display:block}
label{display:block;text-align:start;font-size:14px;margin-top:10px}
input,textarea{display:block;width:100%;margin-top:4px;padding:12px;border:1px solid #ccc;border-radius:12px;font:inherit}
textarea{resize:vertical}
label.btn{margin-top:10px;text-align:center;font-size:15px}
[hidden]{display:none!important}
.gap{margin-top:24px}
`;

export type WaiterPageParts = {
  /** The live page's site data, trimmed to what pricing needs, already script-safe. */
  siteData: string;
  /** The cart scripts at the live page's hashed names (plain names when the page has no asset map, as locally). */
  scripts: string[];
  /** The QR drawing script and waiter.js, also at the live page's hashed names (plain when its map lacks them: locally, or
   *  a page published before they were hashed). The hashed waiter.js names the hashed QR reader worker inside it
   *  (publication-site-assets.ts), so the page needs no map of its own. */
  qrScript: string;
  waiterScript: string;
  /** The live page's data says tier 2 and up (`waiter: 1`). */
  waiter: boolean;
};

const block = (html: string, id: string) =>
  new RegExp(`<script type="application/json" id="${id}">([^<]*)</script>`).exec(html)?.[1] ?? null;

/** The parts of a live page the waiter page needs, or null when it has no menu to price from. */
export function waiterPageParts(liveHtml: string): WaiterPageParts | null {
  const raw = block(liveHtml, "nextap-site-data");
  if (!raw) return null;
  let data: Record<string, unknown>;
  try { data = JSON.parse(raw) as Record<string, unknown>; } catch { return null; }
  const catalog = data.catalog as { products?: unknown[] } | undefined;
  if (!catalog || !Array.isArray(catalog.products) || catalog.products.length === 0 || !data.settings) return null;
  const map = pageAssetMap(liveHtml);
  const named = (path: string) => {
    const hashed = map[path];
    return hashed && scriptPath.test(hashed) ? hashed : path;
  };
  const scripts = CART_SCRIPTS.map(named);
  const swRegister = SW_REGISTER.exec(liveHtml)?.[1];
  if (swRegister) scripts.push(swRegister);
  const trimmed = { language: data.language, copy: data.copy, currency: data.currency, currencyCode: data.currencyCode,
    catalog: data.catalog, liveOffers: data.liveOffers ?? null, media: {}, presentation: {}, settings: data.settings };
  return { siteData: JSON.stringify(trimmed).replace(/</g, "\\u003c"), scripts, waiter: data.waiter === 1,
    qrScript: named(QR_SCRIPT), waiterScript: named(WAITER_SCRIPT) };
}

const cspHash = async (text: string) => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))))}'`;

export type WaiterPageOptions = { slug: string };

/** The page and its Content-Security-Policy (also in the page as a <meta>, for the static host, which sends no headers). */
export async function renderWaiterPage(page: FreeItemPage, parts: WaiterPageParts, options: WaiterPageOptions): Promise<{ html: string; csp: string }> {
  const ar = page.language === "ar";
  const copy = ar ? COPY.ar : COPY.en;
  // a stored palette that misses a contrast pair shows as its readable version (domain/palette-colors.ts)
  const colours = readablePair(page.primary ?? sitePageColor, page.secondary ?? FALLBACK_SECONDARY);
  const primary = colours.primary;
  const secondary = colours.accent;
  // the order code in the café's colours (waiter.js); the template's own colours keep NexTap's gold
  const qr = qrStops(primary, secondary, "white");
  const name = page.businessName;
  const logoSrc = page.logo && (page.logo.mediaAssetId || page.logo.src) ? siteImageSrc(page.mediaBasePath, page.logo) : "";
  const logo = logoSrc ? `<img class="logo" src="${escapeHtml(logoSrc)}" alt="" width="40" height="40">`
    : `<span class="logo" aria-hidden="true">${escapeHtml(Array.from(name.trim())[0] ?? "")}</span>`;
  const style = `:root{--primary:${primary};--secondary:${secondary}}${STYLE}`;
  // The camera picture is a MediaStream (srcObject), which no source list governs; the QR reader worker is same-origin.
  // frame-ancestors has no effect in a <meta>; the Worker route also sends this policy as a header, where it does.
  const csp = `default-src 'none'; script-src 'self'; style-src ${await cspHash(style)}; img-src 'self' https: data: blob:; `
    + "connect-src 'self'; worker-src 'self'; media-src 'self' blob: mediastream:; font-src 'self'; base-uri 'none'; form-action 'none'";
  const scripts = [...parts.scripts, parts.qrScript, parts.waiterScript].map((src) => `<script src="${escapeHtml(src)}" defer></script>`).join("\n");
  return { csp: `${csp}; frame-ancestors 'none'`, html: `<!doctype html>
<html lang="${ar ? "ar" : "en"}" dir="${ar ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp)}">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="${primary}">
<title>${escapeHtml(`${name} · ${copy.title}`)}</title>
<style>${style}</style>
</head>
<body data-slug="${escapeHtml(options.slug)}"${qr ? ` data-qr="${qr.join(",")}"` : ""}>
<header>
<div class="brand">${logo}<span class="name">${escapeHtml(name)}</span></div>
<h1>${escapeHtml(copy.title)}</h1>
<p class="only">${escapeHtml(copy.only)}</p>
</header>
<main>
<button class="main" type="button" data-w="scan">${escapeHtml(copy.scan)}</button>
<p class="small" role="status" data-w-status></p>
<h2>${escapeHtml(copy.open)}</h2>
<div data-w-list="open"><p class="empty">${escapeHtml(copy.empty)}</p></div>
<h2>${escapeHtml(copy.done)}</h2>
<div data-w-list="done"></div>
</main>
<dialog data-w-dialog></dialog>
<script type="application/json" id="nextap-site-data">${parts.siteData}</script>
${scripts}
</body>
</html>` };
}
