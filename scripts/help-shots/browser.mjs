// Owns the phone the pictures are taken on: the global Playwright, one fresh context per picture job with a fixed size,
// clock, time zone and fonts, no motion, and no network but the isolated app.
/* global window, document -- functions passed to the page run in the browser. */
import { execSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { LEAD_DAY } from "./seed.mjs";

export const VIEWPORT = { width: 390, height: 844 };
/** The address the browser sees: the same in every run, so the QR code and links in pictures do not change with the port. */
const APP = "https://nextap.example";
const PAGE = "/owner/businesses/biz-test-001/pages/page-test-001";
const NOW = new Date("2026-12-12T10:00:00Z");
/** The Wi-Fi sign-ups' seven days, as the browser asks (its fixed week) and as the Worker answers (its own clock). */
const day = (from, back) => new Date(Date.parse(`${from}T00:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10);
const realDays = () => Array.from({ length: 7 }, (_, back) => [day("2026-12-12", back), day(day(LEAD_DAY.real(), -1), back)]);
const swap = (text, pairs) => pairs.reduce((out, [from], index) => out.replaceAll(from, `#day${index}#`), text)
  .replace(/#day(\d)#/g, (_, index) => pairs[Number(index)][1]);
const FONTS = "workers/phase1-foundation/public/profile-assets/fonts/templates";
const FACES = [["body-plex-400.", 400], ["body-plex-600.", 600], ["body-plex-ar-400.", 400], ["body-plex-ar-600.", 600]];

export async function launch() {
  let playwright;
  try {
    const global = execSync("npm root -g", { encoding: "utf8" }).trim();
    playwright = createRequire(join(global, "resolve.js"))("playwright");
  } catch { playwright = await import("playwright"); }
  return playwright.chromium.launch({ args: ["--font-render-hinting=none", "--force-color-profile=srgb", "--disable-gpu"] });
}

/** One font for every machine (the repository's own files), and nothing that moves. */
export async function appStyle(root) {
  const { readdir } = await import("node:fs/promises");
  const names = await readdir(join(root, FONTS));
  const faces = await Promise.all(FACES.map(async ([start, weight]) => {
    const file = names.find((name) => name.startsWith(start) && name.endsWith(".woff2"));
    if (!file) throw new Error(`help-shots: font ${start}*.woff2 is missing from ${FONTS}`);
    const family = start.includes("-ar-") ? "ShotArabic" : "ShotLatin";
    return `@font-face{font-family:${family};font-weight:${weight};src:url(data:font/woff2;base64,${(await readFile(join(root, FONTS, file))).toString("base64")}) format("woff2")}`;
  }));
  // The sticky top bar is opaque: a blurred smudge of what scrolled under it reads as a broken picture. No scroll anchoring:
  // content that arrives late would move a page already scrolled into place, differently from run to run.
  return `${faces.join("")}header{background:#fff!important;backdrop-filter:none!important}*,*::before,*::after{overflow-anchor:none!important;font-family:ShotLatin,ShotArabic,sans-serif!important;transition:none!important;animation:none!important;caret-color:transparent!important}`;
}

/** `unchosen`: the phone is told the page style was never chosen. `wrote` is called when the app saves anything. */
export async function openPhone(browser, { origin, locale, style, unchosen = false, wrote = () => {} }) {
  const context = await browser.newContext({
    viewport: VIEWPORT, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce", colorScheme: "light",
    locale: locale === "ar" ? "ar-EG" : "en-GB", timezoneId: "Africa/Cairo", serviceWorkers: "block",
  });
  await context.route("**/*", async (route) => {
    const request = route.request();
    if (!request.url().startsWith(`${APP}/`)) return route.abort();
    const headers = { ...request.headers() };
    if (headers.origin) headers.origin = origin;
    delete headers.referer;
    try {
      let url = origin + request.url().slice(APP.length);
      // A photo upload is not text: its bytes are passed on as they are.
      let postData = request.postDataBuffer() ?? undefined;
      const text = postData?.toString("utf8");
      // Reads are bundled into one POST; anything else that is not a GET changes the demo data.
      if (request.method() !== "GET" && !url.endsWith("/owner/batch")) wrote();
      const leads = url.includes("UtcDay=") || (text?.includes("UtcDay=") ?? false);
      if (leads) {
        url = swap(url, realDays());
        postData = text && swap(text, realDays());
      }
      const response = await route.fetch({ url, headers, ...(postData === undefined ? {} : { postData }) });
      if (!leads && !unchosen) return await route.fulfill({ response });
      let body = await response.text();
      if (leads) body = body.replaceAll(LEAD_DAY.real(), LEAD_DAY.shown);
      if (unchosen) body = body.replace(/(canChooseTemplate\\?":)false/g, "$1true");
      await route.fulfill({ response, body });
    } catch { await route.abort().catch(() => undefined); }
  });
  await context.addInitScript(({ language, css }) => {
    try {
      window.localStorage.setItem("nextap.owner.locale", language);
      // Every screen's tour was offered already, so no offer card ever stands in a picture (help/tour/storage.ts).
      window.localStorage.setItem("nextap.help.v1.tours-offered", JSON.stringify(["overview", "share", "pages", "catalog", "schedules", "media",
        "analytics", "leads", "wifi", "requests", "collaborators", "telegram", "usage", "order-history", "loyalty", "pager-devices", "help"]));
    } catch { /* a frame without storage */ }
    if (window !== window.top) return;
    // A phone that has not been asked yet: the headless browser would otherwise say notifications are blocked.
    if (window.Notification) Object.defineProperty(window.Notification, "permission", { get: () => "default", configurable: true });
    document.addEventListener("DOMContentLoaded", () => {
      const sheet = document.createElement("style");
      sheet.textContent = css;
      document.head.append(sheet);
    });
  }, { language: locale, css: style });
  const page = await context.newPage();
  // Requests in flight, the preview's too (settle waits for none; Playwright's own network-idle never comes back once the
  // preview's frame has been added).
  const open = new Set();
  IN_FLIGHT.set(page, open);
  page.on("request", (request) => open.add(request));
  page.on("requestfinished", (request) => open.delete(request));
  page.on("requestfailed", (request) => open.delete(request));
  await page.clock.setFixedTime(NOW);
  page.setDefaultTimeout(20_000);
  return page;
}

const IN_FLIGHT = new WeakMap();

/** Waits until requests, fonts, pictures and the layout have stopped changing. */
export async function settle(page) {
  await page.waitForLoadState("load");
  const open = IN_FLIGHT.get(page);
  for (let tries = 0, quiet = 0; tries < 100 && quiet < 3; tries += 1) {
    await page.waitForTimeout(100);
    quiet = open?.size ? 0 : quiet + 1;
  }
  for (const frame of page.frames()) {
    await frame.evaluate(async () => {
      await Promise.all([...document.fonts].filter((face) => face.family.startsWith("Shot")).map((face) => face.load()));
      await document.fonts.ready;
      await Promise.all([...document.images].filter((image) => image.loading !== "lazy").map((image) => image.decode().catch(() => undefined)));
    }).catch(() => undefined);
  }
  let before = "";
  let same = 0;
  for (let tries = 0; tries < 80 && same < 2; tries += 1) {
    await page.waitForTimeout(100);
    const [now, loading] = await page.evaluate(() => [`${document.body.innerText}|${document.body.scrollHeight}|${[...document.querySelectorAll("[data-help]")].map((node) => JSON.stringify(node.getBoundingClientRect())).join()}`,
      [...document.querySelectorAll('[data-slot="skeleton"]')].some((node) => node.checkVisibility())]);
    same = now === before && !loading ? same + 1 : 0;
    before = now;
  }
}

export async function goTo(page, screen) {
  await page.goto(`${APP}${PAGE}/${screen}`);
  // The editor has no top bar on a phone, so the first match on the page may be the hidden one.
  await page.locator('[data-testid="owner-main"], [data-testid="live-editor"], header').filter({ visible: true }).first().waitFor();
  // The app loads its spare parts a moment after it first goes idle, and the row above the screen's title then gets 16px
  // shorter: nothing is placed or measured before that (workspace.tsx).
  await page.waitForFunction(() => performance.now() > 2500);
  await settle(page);
}

export const marked = (page, anchor) => page.locator(`[data-help="${anchor}"]`).filter({ visible: true }).first();

/** The control carrying the marker, or an error naming where it was wanted. */
export async function findMarked(page, anchor, where) {
  const element = marked(page, anchor);
  try { await element.waitFor({ state: "visible", timeout: 10_000 }); }
  catch {
    const count = await page.locator(`[data-help="${anchor}"]`).count();
    throw new Error(`help-shots: ${where}: the marker data-help="${anchor}" is ${count ? "hidden" : "missing"}`);
  }
  return element;
}

/** A menu marker that is not on the bottom bar is reached through More on a phone. */
export async function reveal(page, anchor, where) {
  if (anchor.startsWith("nav.") && anchor !== "nav.menu" && !(await marked(page, anchor).isVisible())) {
    await (await findMarked(page, "nav.menu", where)).click();
    await settle(page);
  }
  return findMarked(page, anchor, where);
}
