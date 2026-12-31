// Owns the free-item page (`/b/<slug>/free#t=<token>`): one small document with the business's name, logo and colours,
// which only shows a code for the cashier. No inputs, login or payment. It holds only the live publication's facts, so it
// is written to the static host with the page (domain/public-static-host.ts) and cached like `/b/<slug>`; its CSP is a
// <meta> with the hashes of its one style and one script, because R2 cannot send headers. The reward's wording comes
// from the card call, so an owner's new wording needs no republish. The guest's card token stays in the address
// fragment: the inline script reads it, POSTs it to /api/loyalty/card/<slug> (routes/pager.ts) and, when a free item is
// ready, shows a short "you won" reveal. The token gives nothing at the counter (owner, Dec 30): on the guest's own phone,
// which keeps a code that does (site/stamps.js), it draws that code with NexTap's gold QR (N mark, swarm animation)
// script (public/profile-assets/site/assets/vendor/gold-qr-swarm.js); anywhere else it says to ask a manager. Data comes from
// domain/loyalty-guest.ts freeItemPage; link preview tags from site-share-meta.ts; the route is routes/loyalty-free.ts.
import { escapeHtml } from "../profile-view-model";
import type { FreeItemPage } from "../../domain/loyalty-guest";
import { siteShareMetaTags } from "./site-share-meta";
import { siteImageSrc } from "./site-profile-helpers";
import { sitePageColor } from "./site-page-color";
import { hexOf, isHexColor, lighten, qrStops, readablePair, rgbOf } from "../../domain/palette-colors";

const QR_SCRIPT = "/profile-assets/site/assets/vendor/gold-qr-swarm.js";
const FALLBACK_SECONDARY = "#c9a34e";
const CONFETTI_GOLD = "#f6c945";
/** The template's gold accents: a café on them keeps the confetti's own gold; any other accent gets a light shade of itself. */
const GOLD_ACCENTS = new Set([FALLBACK_SECONDARY, "#d7ad58"]);

const COPY = {
  en: {
    title: "Your free item", only: "This page shows your free item. No login or payment.",
    checking: "Checking your code…", won: "You won {reward}!", fallbackReward: "a free item",
    show: "Show this code to the cashier.", ask: "To get it, ask a manager at the counter and give them your number.", qr: "Free item code for the cashier",
    none: "No free item is ready on this code right now. Keep collecting stamps on your next visits.",
    held: "This gift is in an order now. If the order is cancelled, it comes back here.",
    offline: "We could not check your code. Check your connection and reload this page.",
    use: "Use it in your order",
    shareTitle: (name: string) => `${name} · Your free item`, shareDescription: "See your free item. No login or payment.",
  },
  ar: {
    title: "هديتك المجانية", only: "هذه الصفحة تعرض هديتك المجانية. بدون تسجيل دخول أو دفع.",
    checking: "جارٍ التحقق من الكود…", won: "كسبت {reward}!", fallbackReward: "هدية مجانية",
    show: "اعرض هذا الكود على الكاشير.", ask: "للحصول عليها اطلبها من المدير عند الكاشير وأخبره برقمك.", qr: "كود الهدية المجانية للكاشير",
    none: "لا توجد هدية جاهزة على هذا الكود الآن. استمر في جمع الأختام في زياراتك القادمة.",
    held: "هذه الهدية في طلب الآن. إذا أُلغي الطلب ستعود هنا.",
    offline: "تعذر التحقق من الكود. تأكد من الاتصال وأعد تحميل الصفحة.",
    use: "استخدمها في طلبك",
    shareTitle: (name: string) => `${name} · هديتك المجانية`, shareDescription: "اعرف هديتك المجانية. بدون تسجيل دخول أو دفع.",
  },
} as const;

/** The page's stylesheet; colours arrive as CSS variables set from validated #rrggbb values. */
const STYLE = `
*{box-sizing:border-box}html,body{margin:0}
body{min-height:100dvh;display:grid;place-items:center;padding:20px;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Tahoma,sans-serif;
color:#1d1b1a;background:var(--primary);background:linear-gradient(160deg,var(--primary),color-mix(in srgb,var(--primary) 70%,#000))}
[dir=rtl] body{font-family:Tajawal,system-ui,Tahoma,sans-serif}
.card{width:min(100%,380px);background:#fff;border-radius:24px;padding:24px 20px;text-align:center;box-shadow:0 18px 50px rgb(0 0 0/.28)}
.brand{display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:12px}
.logo{width:48px;height:48px;border-radius:50%;object-fit:cover;background:var(--secondary);display:grid;place-items:center;color:#fff;font-weight:700;font-size:20px}
.name{font-weight:700;font-size:17px;overflow-wrap:anywhere}
h1{margin:4px 0 6px;font-size:22px;color:var(--primary)}
.only{margin:0 0 18px;font-size:14px;color:#5b5552}
.state{margin:0}.state[hidden]{display:none}
.won{margin:0 0 12px;font-size:20px;font-weight:700}
.stage{position:relative;display:grid;place-items:center;min-height:272px}.stage[hidden]{display:none}
.qr{padding:12px;background:#fff;border-radius:16px;border:2px solid var(--secondary)}
.qr canvas{display:block}
.show{margin:12px 0 0;font-weight:600}
.use{display:block;margin:12px 0 0;padding:13px;border-radius:24px;background:var(--primary);color:#fff;font-weight:700;text-decoration:none}.use[hidden]{display:none}
.calm{padding:18px 8px;color:#45403d}
.reveal{position:absolute;inset:0;display:grid;place-items:center;background:#fff;border-radius:16px;overflow:hidden;transition:opacity .35s ease}
.reveal.done{opacity:0;pointer-events:none}
.gift{width:104px;height:104px;animation:pop .7s cubic-bezier(.2,1.4,.4,1) both}
.bit{position:absolute;top:45%;left:50%;width:8px;height:12px;border-radius:2px;opacity:0;animation:burst 1.2s ease-out forwards}
@keyframes pop{0%{transform:scale(.2) rotate(-14deg);opacity:0}60%{transform:scale(1.12) rotate(4deg);opacity:1}100%{transform:none;opacity:1}}
@keyframes burst{0%{transform:translate(-50%,-50%);opacity:1}100%{transform:translate(var(--x),var(--y)) rotate(var(--r));opacity:0}}
@media (prefers-reduced-motion:reduce){.reveal{display:none}.gift,.bit{animation:none}}
`;

/** Runs in the guest's browser. The token is read from the fragment only and sent in a POST body, never in a URL. */
const SCRIPT = `(() => {
  const body = document.body;
  const show = (id) => { for (const el of document.querySelectorAll(".state")) el.hidden = el.id !== id; };
  const match = /(?:^#|&)t=([A-Za-z0-9_-]{64})(?=&|$)/.exec(location.hash);
  if (!match) { show("none"); return; }
  const token = match[1];
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const domReady = new Promise((resolve) => document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", resolve, { once: true }) : resolve());
  const drawQr = (code) => {
    const box = document.getElementById("qr");
    const swarm = globalThis.GoldQrSwarm;
    if (!swarm) return false;
    const canvas = document.createElement("canvas");
    box.append(canvas);
    // NexTap's own QR (owner, Dec 13): the N mark in the centre and the swarm animation, which starts as the gift reveal
    // ends; in data-qr, a deeper gold (DEEP_GOLD) or the café's own colours (owner Dec 15). Error correction H keeps the code readable
    // under the mark; reduced motion settles without the swarm.
    const ink = box.dataset.qr?.split(",");
    qr = swarm.mountGoldQrSwarm(canvas, { value: code, size: 248, showLogo: true, shown: false, paper: "#ffffff", labels: { label: box.dataset.label },
      ...(ink && { gradient: { angle: Math.PI / 4, stops: ink.map((c, i) => [i / (ink.length - 1), c]) }, inkLogo: true }) });
    // The swarm sizes its store to size x devicePixelRatio and then resets the width attribute; sized again so a 3x phone scans it.
    canvas.width = canvas.height = Math.round(248 * Math.max(1, devicePixelRatio || 1));
    return true;
  };
  let qr = null;
  const showQr = () => qr?.update({ shown: true });
  const reveal = () => {
    const layer = document.getElementById("reveal");
    if (!layer) return;
    const colors = (body.dataset.confetti || "").split(",");
    for (let i = 0; i < 18; i += 1) {
      const bit = document.createElement("span");
      bit.className = "bit";
      bit.style.background = colors[i % colors.length];
      bit.style.setProperty("--x", Math.round(Math.random() * 280 - 140) + "px");
      bit.style.setProperty("--y", Math.round(Math.random() * -200 + 40) + "px");
      bit.style.setProperty("--r", Math.round(Math.random() * 720 - 360) + "deg");
      bit.style.animationDelay = Math.round(Math.random() * 180) + "ms";
      layer.append(bit);
    }
    if (qr) setTimeout(() => { layer.classList.add("done"); showQr(); setTimeout(() => layer.remove(), 400); }, 1500);
  };
  // The code this phone keeps, from its own order or its PIN: the only one the page shows or uses.
  let own;
  try { const code = JSON.parse(localStorage.getItem("nextap:stamps:" + body.dataset.slug))?.code; if (typeof code === "string" && code.length === 44) own = code; } catch {}
  // A gift that works in the cart: the menu opens with it chosen.
  const useInOrder = (data) => {
    const link = document.getElementById("use");
    if (!data.gift) return;
    link.hidden = false;
    link.addEventListener("click", () => {
      try { localStorage.setItem("nextap:use:" + body.dataset.slug, JSON.stringify(own)); } catch {}
    });
  };
  fetch(body.dataset.api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, gift: 1, code: own }),
    credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" })
    .then((response) => response.json().catch(() => ({})).then((data) => ({ response, data })))
    .then(async ({ response, data }) => {
      if (!response.ok && response.status !== 404 && response.status !== 400) { show("offline"); return; }
      if (!response.ok || data.state !== "card" || data.held || !(data.rewardsReady > 0)) { show(data.held ? "held" : "none"); return; }
      await domReady;
      const won = document.getElementById("won");
      const reward = String((document.documentElement.dir === "rtl" ? data.rewardAr : data.rewardEn) || "").trim() || won.dataset.fallback;
      won.textContent = won.dataset.template.replace("{reward}", reward);
      show("ready");
      if (own && data.code) {
        useInOrder(data);
        if (!drawQr(own)) { show("offline"); return; }
        if (still) { document.getElementById("reveal")?.remove(); showQr(); return; }
      } else {
        const line = document.getElementById("show");
        line.textContent = line.dataset.ask;
        document.getElementById("qr").hidden = true;
        if (still) { document.getElementById("stage").hidden = true; return; }
      }
      reveal();
    }, () => show("offline"));
})();`;

const GIFT_SVG = `<svg class="gift" viewBox="0 0 64 64" aria-hidden="true"><rect x="8" y="26" width="48" height="32" rx="4" fill="var(--primary)"/>
<rect x="4" y="18" width="56" height="12" rx="3" fill="var(--primary)"/><rect x="28" y="18" width="8" height="40" fill="var(--secondary)"/>
<path d="M32 18c-6-12-20-10-16-2 2 4 10 3 16 2zm0 0c6-12 20-10 16-2-2 4-10 3-16 2z" fill="none" stroke="var(--secondary)" stroke-width="4" stroke-linejoin="round"/></svg>`;

/** NexTap's gold for this page's code, darker than the shared one (owner, Dec 22): the cashier scans it off a phone, and on white
 * the shared gold is hard to read in glare. Drawn as here and read by the app's own reader (qr-reader-worker.js) under tilt, haze
 * and blur: shared 0 of 36, this one 24 of 36. The same stops as the last-stamp film's code (last-stamp.js). The business and
 * Wi-Fi codes keep the shared gold. */
const DEEP_GOLD = ["#6e4c14", "#a77a28", "#7f5d1c"];

export type FreeItemPageOptions = { slug: string; pageUrl: string | null };

const cspHash = async (text: string) => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))))}'`;

/** The page and its Content-Security-Policy (also in the page as a <meta>, for the static host, which sends no headers). */
export async function renderFreeItemPage(page: FreeItemPage, options: FreeItemPageOptions): Promise<{ html: string; csp: string }> {
  const ar = page.language === "ar";
  const copy = ar ? COPY.ar : COPY.en;
  // a stored palette that misses a contrast pair shows as its readable version (domain/palette-colors.ts)
  const colours = readablePair(page.primary ?? sitePageColor, page.secondary ?? FALLBACK_SECONDARY);
  const primary = colours.primary;
  const secondary = colours.accent;
  const qrInk = qrStops(primary, secondary, "white") ?? DEEP_GOLD;
  const sparkle = GOLD_ACCENTS.has(secondary.toLowerCase()) || !isHexColor(secondary) ? CONFETTI_GOLD : hexOf(lighten(rgbOf(secondary), 0.4));
  const name = page.businessName;
  const logoSrc = page.logo && (page.logo.mediaAssetId || page.logo.src) ? siteImageSrc(page.mediaBasePath, page.logo) : "";
  const logo = logoSrc ? `<img class="logo" src="${escapeHtml(logoSrc)}" alt="" width="48" height="48">`
    : `<span class="logo" aria-hidden="true">${escapeHtml(Array.from(name.trim())[0] ?? "")}</span>`;
  const share = siteShareMetaTags({ businessName: name, language: page.language, logo: page.logo ?? { src: "", alt: "" },
    cover: page.cover ?? { src: "", alt: "" }, ...(page.mediaBasePath ? { mediaBasePath: page.mediaBasePath } : {}) },
  options.pageUrl, { title: copy.shareTitle(name), description: copy.shareDescription });
  const style = `:root{--primary:${primary};--secondary:${secondary}}${STYLE}`;
  // frame-ancestors has no effect in a <meta>; the Worker route also sends this policy as a header, where it does.
  const csp = `default-src 'none'; script-src 'self' ${await cspHash(SCRIPT)}; style-src ${await cspHash(style)}; img-src 'self' https: data:; `
    + "connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'";
  return { csp: `${csp}; frame-ancestors 'none'`, html: `<!doctype html>
<html lang="${ar ? "ar" : "en"}" dir="${ar ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp)}">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="${primary}">
<title>${escapeHtml(copy.shareTitle(name))}</title>
${share.join("\n")}
<style>${style}</style>
</head>
<body data-slug="${escapeHtml(options.slug)}" data-api="/api/loyalty/card/${escapeHtml(encodeURIComponent(options.slug))}" data-confetti="${primary},${secondary},${sparkle}">
<main class="card">
<div class="brand">${logo}<span class="name">${escapeHtml(name)}</span></div>
<h1>${escapeHtml(copy.title)}</h1>
<p class="only">${escapeHtml(copy.only)}</p>
<p class="state calm" id="checking" role="status">${escapeHtml(copy.checking)}</p>
<section class="state" id="ready" hidden>
<p class="won" id="won" data-template="${escapeHtml(copy.won)}" data-fallback="${escapeHtml(copy.fallbackReward)}"></p>
<div class="stage" id="stage"><div class="qr" id="qr" data-label="${escapeHtml(copy.qr)}" data-qr="${qrInk.join(",")}"></div><div class="reveal" id="reveal" aria-hidden="true">${GIFT_SVG}</div></div>
<p class="show" id="show" data-ask="${escapeHtml(copy.ask)}">${escapeHtml(copy.show)}</p>
<a class="use" id="use" href="/b/${escapeHtml(encodeURIComponent(options.slug))}" hidden>${escapeHtml(copy.use)}</a>
</section>
<p class="state calm" id="none" role="status" hidden>${escapeHtml(copy.none)}</p>
<p class="state calm" id="held" role="status" hidden>${escapeHtml(copy.held)}</p>
<p class="state calm" id="offline" role="alert" hidden>${escapeHtml(copy.offline)}</p>
</main>
<script src="${QR_SCRIPT}" defer></script>
<script>${SCRIPT}</script>
</body>
</html>` };
}
