// The customer page's gift PIN screens in a real browser, from the files: a bare page with the page's stylesheets, zoomed as
// the page is on a narrow phone, the server's answers given by the test. No server runs.
import { readFileSync } from "node:fs";
import type { Browser, Page } from "@playwright/test";

const SITE = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, SITE), "utf8");
const escapeLine = /globalThis\.SiteEscape = .*;/.exec(read("catalog-data.js"))?.[0] ?? "";

export type Call = { path: string; body: Record<string, unknown> };
export type Api = (path: string, body: Record<string, unknown>) => [number, unknown] | undefined;
export type PinPage = { page: Page; calls: Call[]; api: (next: Api) => void; errors: string[] };

/** A kept order token of one number; `seed` picks the number. */
export const token = (seed: string) => seed.repeat(64).slice(0, 64);

export async function pinPage(browser: Browser, options: { lang?: "en" | "ar"; width?: number; height?: number; storage?: Record<string, unknown>; scripts: string[]; stamps?: boolean }): Promise<PinPage> {
  const { lang = "en", width = 390, height = 760, storage = {}, scripts } = options, ar = lang === "ar";
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", hasTouch: true });
  const page = await context.newPage(), calls: Call[] = [], errors: string[] = [];
  let answer: Api = () => undefined;
  page.on("pageerror", (error) => { errors.push(String(error)); });
  const stamps = options.stamps ? `<section class="cart-card"><div class="cart-line">${ar ? "هديتك جاهزة" : "Your free item is ready"}</div><p class="cart-desc">${ar ? "قل رقمك للكاشير لتحصل عليها" : "Tell the cashier your number to get it"}</p><p>${ar ? "قهوة مجانية" : "Free coffee"}</p><div class="cart-line">${ar ? "أختامك" : "Your stamps"}<p class="cart-desc">2 / 5</p></div></section>` : "";
  const html = `<!doctype html><html lang="${lang}" dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,minimum-scale=1">
<link rel="stylesheet" href="/profile-assets/site/site.css">${ar ? '<link rel="stylesheet" href="/profile-assets/site/site-rtl.css">' : ""}</head><body><div class="app"><div id="page-cart" style="position:absolute;inset:0;overflow:auto;padding:16px;background:#f6f1ee"><div id="cart-orders"></div><div id="cart-stamps">${stamps}</div></div></div>
<script>(() => { const a = document.querySelector('.app'), z = Math.min(1, innerWidth / 390); a.dataset.scale = z; a.style.zoom = z; a.style.height = innerHeight / z + 'px'; a.style.left = innerWidth / (2 * z) - 195 + 'px'; })();
${escapeLine}
globalThis.SiteCopy = { t: key => (${JSON.stringify(ar ? { Close: "إغلاق" } : {})})[key] || key };
globalThis.__nextapSiteData = { publicPageSlug: 'cafe', catalog: { pageId: 'p1' } };
globalThis.seen = [];
globalThis.SiteStamps = reply => { seen.push(reply ?? null); };
</script>${scripts.map((name) => `<script src="/profile-assets/site/${name}.js"></script>`).join("")}</body></html>`;
  await context.addInitScript((kept) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    for (const [key, value] of Object.entries(kept)) localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
  }, storage);
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    const file = /^\/profile-assets\/site\/([a-z-]+\.(js|css))$/.exec(url.pathname);
    if (file) return route.fulfill({ contentType: file[2] === "js" ? "text/javascript; charset=utf-8" : "text/css; charset=utf-8", body: read(file[1]!) });
    if (url.pathname.startsWith("/api/")) {
      const body = JSON.parse(route.request().postData() || "{}") as Record<string, unknown>;
      calls.push({ path: url.pathname, body });
      const [status, json] = answer(url.pathname, body) ?? [404, {}];
      return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(json) });
    }
    return route.fulfill({ status: 404, body: "" });
  });
  // no live connection: order-ready.js then checks by itself, and nothing leaves this machine
  await context.routeWebSocket(/.*/, (socket) => { void socket.close(); });
  await page.goto("https://cafe.test/");
  return { page, calls, errors, api: (next) => { answer = next; } };
}
