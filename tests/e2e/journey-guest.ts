// Owns the guest-page actions the journey specs share: opening a published café, waiting for it to be ready, adding items,
// sending a table order, the WhatsApp interception and the layout measurements. Excludes café building (journey-helpers.ts)
// and the staff phone (journey-cashier.ts). Selectors come from the guest page source
// (workers/phase1-foundation/public/profile-assets/site/*.js, src/profile-ui/site/*.ts) and tests/e2e/customer-view.spec.ts.
import { expect, request as playwrightRequest, type BrowserContext, type Page } from "@playwright/test";
import { WORKER } from "./journey-helpers";
import { siteTemplates } from "../../workers/phase1-foundation/src/domain/site-templates";
import { decodePng } from "./png-pixels.mjs";

export const guestUrl = (slug: string, language?: "en" | "ar") => `${WORKER}/b/${slug}${language ? `/${language}` : ""}`;

/** Opens the published page and waits until its preloader is gone (the page is usable). */
export async function openGuest(page: Page, slug: string, language?: "en" | "ar"): Promise<void> {
  await page.goto(guestUrl(slug, language));
  await waitReady(page);
}

export async function waitReady(page: Page, timeout = 30_000): Promise<void> {
  await page.waitForFunction(() => {
    const preloader = document.getElementById("preloader");
    return !preloader || getComputedStyle(preloader).visibility === "hidden";
  }, undefined, { timeout });
}

/** Collects every wa.me / api.whatsapp.com address the page opens; the request itself never leaves the machine. */
export async function interceptWhatsApp(context: BrowserContext): Promise<{ urls: string[] }> {
  const seen = { urls: [] as string[] };
  await context.route("https://**/*", async (route) => {
    const host = new URL(route.request().url()).hostname;
    if (host === "wa.me" || host === "api.whatsapp.com") {
      seen.urls.push(route.request().url());
      await route.abort();
    } else await route.abort();
  });
  return seen;
}

export const tab = (page: Page, index: 0 | 1 | 2) => page.locator(`.tabbar .tab[data-index="${index}"]`);

/** The item's card in the menu, by its name: All shows only a few items, so the categories are opened one by one until it is there. */
export async function itemCard(page: Page, name: string) {
  const card = page.locator(`#sections > .section:not(.is-leaving) .pc[aria-label^="${name}"]`).first();
  const chips = page.locator("#chips .chip");
  await expect.poll(() => chips.count(), { timeout: 15_000 }).toBeGreaterThan(0);
  for (let i = 0, n = await chips.count(); i < n && !(await card.count()); i += 1) {
    if ((await chips.nth(i).getAttribute("aria-pressed")) !== "true") await chips.nth(i).click();
    await page.waitForTimeout(900);   // the turn, then the category's last cards
  }
  return card;
}

/** Opens an item's window from the menu tab by the item's name. */
export async function openItem(page: Page, name: string): Promise<void> {
  await tab(page, 1).click();
  const product = await itemCard(page, name);
  await product.scrollIntoViewIfNeeded();
  await product.click();
  await page.locator("dialog.sheet-dialog[open]").waitFor({ timeout: 10_000 });
}

/** Adds one item (quantity times, with the guest's note on it) and closes the window, then returns to wherever the page was. */
export async function addItem(page: Page, name: string, quantity = 1, note = ""): Promise<void> {
  await openItem(page, name);
  if (note) await page.locator("#sheet-note input").fill(note);
  for (let i = 1; i < quantity; i += 1) await page.locator("#qty-plus").click();
  await page.locator("#add-cart").click();
  await page.locator("#sheet-close").click();
  await expect(page.locator("dialog.sheet-dialog[open]")).toHaveCount(0, { timeout: 10_000 });
}

/** Before a page opens: what its group code carries is kept on the code's own canvas, for shownCode. */
export const keepShownCode = (context: BrowserContext) => context.addInitScript(() => {
  type Swarm = { mountGoldQrSwarm(canvas: HTMLCanvasElement, options: { value: string }): unknown };
  let kept: Swarm | undefined;
  Object.defineProperty(window, "GoldQrSwarm", { configurable: true, get: () => kept, set: (real: Swarm) => {
    kept = { ...real, mountGoldQrSwarm: (canvas, options) => { canvas.dataset.code = options.value; return real.mountGoldQrSwarm(canvas, options); } };
  } });
});
/** The address the code on the screen carries: an earlier code's sharp copy can still be drawn off the page after a new one shows. */
export const shownCode = async (page: Page) => (await page.locator(".gc .gc-qr canvas").getAttribute("data-code")) ?? "";
/** Opens this phone's own code from the cart; the address it carries. */
export async function openCode(page: Page): Promise<string> {
  await page.locator(".cart-group").click();
  await page.locator('.gc [data-gc="show"]').click();
  await expect(page.locator(".gc .gc-qr canvas")).toBeVisible({ timeout: 15_000 });
  return shownCode(page);
}
/** The phone that orders opens a friend's code, as its camera app would, and the items join its cart. */
export async function takeCode(page: Page, address: string): Promise<void> {
  await page.goto("about:blank");
  await page.goto(address);
  await expect(page.locator(".gc [role=status].gc-ok")).toBeVisible({ timeout: 30_000 });
  await page.locator('.gc [data-gc="close"]').click();
  await expect(page.locator(".gc[open]")).toHaveCount(0);
  await tab(page, 2).click();
}

export const cartBadge = (page: Page) => page.locator("#cart-badge flow-number").getAttribute("value");

/** Opens the cart tab and chooses on-site (0), delivery (1) or pickup (2). */
export async function chooseMode(page: Page, mode: 0 | 1 | 2): Promise<void> {
  await tab(page, 2).click();
  await page.locator(`.cart-seg[data-mode="${mode}"], #cart-receive [data-mode="${mode}"]`).first().click();
}

/** Types the guest's name and number. Once the page knows both they are one plain line, whose Change opens the fields again. */
export async function fillWho(page: Page, name: string, phone?: string): Promise<void> {
  const change = page.locator('[data-change="who"]');
  if (await change.isVisible()) await change.click();
  await page.locator("#cart-name").fill(name);
  if (phone) await page.locator("#cart-phone").fill(phone);
}

/** Fills the on-site form and confirms; resolves when the receipt stamp shows. */
export async function sendTableOrder(page: Page, details: { table: string; name: string; note?: string }): Promise<void> {
  await tab(page, 2).click();
  await page.locator("#table-number").fill(details.table);
  await fillWho(page, details.name);
  if (details.note) await page.locator("#cart-note-text").fill(details.note);
  await page.locator("#cart-summary .cart-confirm").click();
  await page.locator(".cf-overlay").waitFor({ timeout: 15_000 });
}

/**
 * The receipt stamp's text as cart.js writes it ("Sent" when the staff phone got the order). Read from the DOM, not
 * innerText: site.css draws the stamp in capitals (text-transform: uppercase), so innerText would give "SENT".
 */
export const stampText = async (page: Page) => ((await page.locator(".cf-stamp").first().textContent()) ?? "").trim();

/** Bounding boxes of the pieces of the profile top, in page pixels (null when the piece is not drawn). */
export type TopLayout = {
  hero: DOMRectLike | null; cover: DOMRectLike | null; logo: DOMRectLike | null; band: DOMRectLike | null; update: DOMRectLike | null;
  /** The update's visible message strip (.tape). */
  tape: DOMRectLike | null;
  quick: DOMRectLike | null; tiles: DOMRectLike[]; viewportWidth: number; scrollWidth: number;
};
export type DOMRectLike = { top: number; bottom: number; left: number; right: number; width: number; height: number };

export function topLayout(page: Page): Promise<TopLayout> {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) return null;
      const r = element.getBoundingClientRect();
      const scroll = window.scrollY;
      return { top: r.top + scroll, bottom: r.bottom + scroll, left: r.left, right: r.right, width: r.width, height: r.height };
    };
    const tiles = [...document.querySelectorAll<HTMLElement>("section.quick .qa")].map((element) => {
      const r = element.getBoundingClientRect();
      const scroll = window.scrollY;
      return { top: r.top + scroll, bottom: r.bottom + scroll, left: r.left, right: r.right, width: r.width, height: r.height };
    });
    return {
      hero: box(".site-hero"), cover: box(".site-hero-cover > img"), logo: box(".site-hero-logo-btn"), band: box(".contacts-band"), update: box("section.update"), tape: box("section.update .tape"),
      quick: box("section.quick"), tiles, viewportWidth: window.innerWidth, scrollWidth: document.documentElement.scrollWidth,
    };
  });
}

/**
 * The empty-field layout rule: the quick-action tiles start below the Add to contacts band, below the update's message
 * strip (when drawn), and below the hero. Returns the numbers so the spec can record them.
 */
export function assertQuickRowBelowBands(layout: TopLayout): { gapToBand: number | null; gapToUpdate: number | null; gapToHero: number | null } {
  expect(layout.tiles.length, "quick action tiles drawn").toBeGreaterThan(0);
  const tilesTop = Math.min(...layout.tiles.map((tile) => tile.top));
  const quickTop = layout.quick?.top ?? tilesTop;
  const top = Math.min(tilesTop, quickTop);
  const gap = (above: DOMRectLike | null) => (above ? top - above.bottom : null);
  const gaps = { gapToBand: gap(layout.band), gapToUpdate: gap(layout.tape), gapToHero: gap(layout.hero) };
  if (layout.band) expect(top, "quick row top vs the Add to contacts band bottom").toBeGreaterThanOrEqual(layout.band.bottom - 0.5);
  if (layout.update) expect(layout.tape, "the update band draws its message strip").not.toBeNull();
  if (layout.tape) expect(top, "quick row top vs the update message strip bottom").toBeGreaterThanOrEqual(layout.tape.bottom - 0.5);
  if (layout.hero) expect(top, "quick row top vs the hero bottom").toBeGreaterThanOrEqual(layout.hero.bottom - 0.5);
  return gaps;
}

/** Two tiles of the quick row must not overlap each other or leave the 390 px screen. */
export function assertTilesInsideScreen(layout: TopLayout): void {
  for (const tile of layout.tiles) {
    expect(tile.left, "tile inside left edge").toBeGreaterThanOrEqual(-0.5);
    expect(tile.right, "tile inside right edge").toBeLessThanOrEqual(layout.viewportWidth + 0.5);
  }
  const sorted = [...layout.tiles].sort((a, b) => a.left - b.left);
  for (let i = 1; i < sorted.length; i += 1) expect(sorted[i]!.left, "tiles do not overlap").toBeGreaterThanOrEqual(sorted[i - 1]!.right - 0.5);
}

/** Relative luminance contrast of the first visible text node's colour against its resolved background. */
export function contrastOf(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const element = document.querySelector<HTMLElement>(sel);
    if (!element) return 0;
    const parse = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
    const lum = ([r = 0, g = 0, b = 0]: number[]) => {
      const f = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const background = (node: HTMLElement | null): number[] => {
      for (let current = node; current; current = current.parentElement) {
        const values = parse(getComputedStyle(current).backgroundColor);
        if (values.length >= 3 && (values.length === 3 || (values[3] ?? 1) > 0.9)) return values;
      }
      return [255, 255, 255];
    };
    const fg = lum(parse(getComputedStyle(element).color));
    const bg = lum(background(element));
    const [hi, lo] = fg > bg ? [fg, bg] : [bg, fg];
    return (hi + 0.05) / (lo + 0.05);
  }, selector);
}

/**
 * Contrast of text drawn over a photo (the product card's name and price sit on its photo's shade, site-overlay.css .pc-shade), where
 * contrastOf's flat-colour walk would read the card's hidden stand-in colour. The text is made transparent for one
 * element screenshot, and its colour is compared with the mean luminance of what is behind it, then put back.
 */
export async function contrastOverPhoto(page: Page, selector: string): Promise<number> {
  const element = page.locator(selector).first();
  const color = await element.evaluate((node: HTMLElement) => {
    const text = getComputedStyle(node).color;
    node.dataset.e2eColor = node.style.color;
    node.style.setProperty("color", "transparent", "important");
    node.style.setProperty("text-shadow", "none", "important");
    return text;
  });
  const png = await element.screenshot({ animations: "disabled" });
  await element.evaluate((node: HTMLElement) => {
    node.style.removeProperty("text-shadow");
    node.style.color = node.dataset.e2eColor ?? "";
    delete node.dataset.e2eColor;
  });
  const linear = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (r: number, g: number, b: number) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  const raster = decodePng(png);
  let sum = 0;
  for (let i = 0; i < raster.width * raster.height; i += 1) sum += lum(raster.data[i * 4] ?? 0, raster.data[i * 4 + 1] ?? 0, raster.data[i * 4 + 2] ?? 0);
  const background = sum / Math.max(1, raster.width * raster.height);
  const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).map(Number);
  const text = lum(r, g, b);
  const [hi, lo] = text > background ? [text, background] : [background, text];
  return (hi + 0.05) / (lo + 0.05);
}

/** True when every interactive control inside `selector` is at least 44 by 44 CSS pixels (or reports which ones are not). */
export function smallTargets(page: Page, selector = "body", minimum = 44): Promise<string[]> {
  return page.evaluate(({ scope, min }) => {
    const root = document.querySelector(scope);
    if (!root) return ["scope missing"];
    const bad: string[] = [];
    for (const element of root.querySelectorAll<HTMLElement>("a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=radio], [role=tab]")) {
      const style = getComputedStyle(element);
      if (style.visibility === "hidden" || style.display === "none" || element.closest("[hidden], [inert]")) continue;
      const r = element.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.width < min - 0.5 || r.height < min - 0.5) bad.push(`${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}.${String(element.className).split(" ")[0] ?? ""} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    return bad;
  }, { scope: selector, min: minimum });
}

/** The plain order code a guest's phone shows a waiter (NXO1:j + base64url JSON; see public/profile-assets/waiter.js decode). `orderedAt` is epoch ms. */
export function makeOrderCode(order: { id?: string; table: string; lines: Array<[string, number]>; name?: string; phone?: string; note?: string; orderedAt?: number }): { code: string; id: string } {
  const id = order.id ?? crypto.randomUUID();
  const json = { i: id, t: order.table, l: order.lines, ...(order.name ? { n: order.name } : {}), ...(order.phone ? { p: order.phone } : {}), ...(order.note ? { o: order.note } : {}),
    a: Math.floor((order.orderedAt ?? Date.now()) / 60_000) };
  return { code: `NXO1:j${Buffer.from(JSON.stringify(json), "utf8").toString("base64url")}`, id };
}

/**
 * One guest order straight to the order route, from a fresh browser-less client (its own device cookie, so the per-phone gap
 * does not link two calls). Table orders need a table and name; pass `mode: "delivery"` or "pickup" with `phone` for the others.
 */
export async function sendGuestOrder(slug: string, order: { table?: string; name?: string; mode?: "dine_in" | "delivery" | "pickup"; phone?: string; details?: string; building?: string;
  items?: Array<{ name: string; quantity: number }>; note?: string; idempotencyKey?: string } = {}): Promise<{ status: number; json: Record<string, unknown>; text: string }> {
  const client = await playwrightRequest.newContext();
  try {
    const mode = order.mode ?? "dine_in";
    const response = await client.post(`${WORKER}/api/pager/${slug}`, { data: {
      idempotencyKey: order.idempotencyKey ?? crypto.randomUUID(), mode,
      ...(mode === "dine_in" ? { tableNumber: order.table ?? "1" } : {}),
      ...(mode === "delivery" ? {} : { customerName: order.name ?? "Guest" }),
      ...(order.phone ? { phone: order.phone } : {}), ...(order.details ? { details: order.details } : {}), ...(order.building ? { building: order.building } : {}), ...(order.note ? { note: order.note } : {}),
      items: order.items ?? [{ name: "Flat white", quantity: 1 }],
    } });
    const text = await response.text();
    let json: Record<string, unknown> = {};
    try { json = JSON.parse(text) as Record<string, unknown>; } catch { /* not JSON */ }
    return { status: response.status(), json, text };
  } finally {
    await client.dispose();
  }
}

/** The first colour variable of a template (never classic, which adds none): its name and value as the page's style text spells them. */
export function templateMarker(id: string): { name: string; value: string; text: string } {
  const entry = siteTemplates.find((template) => template.id === id);
  if (!entry || id === "classic") throw new Error(`no template tokens for ${id}`);
  // --primary and --accent can be shown in a more readable version than the template's own (site-template.ts)
  const [name, value] = Object.entries(entry.tokens).find(([key]) => key !== "--primary" && key !== "--accent")!;
  return { name, value, text: `${name}:${value}` };
}
