// Owns the phone the pictures are taken on: the global Playwright, one fresh context per picture job with a fixed size,
// clock, time zone and fonts, no motion, and no network but the isolated app.
/* global window, document -- functions passed to the page run in the browser. */
import { execSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";

export const VIEWPORT = { width: 390, height: 844 };
/** The address the browser sees: the same in every run, so the QR code and links in pictures do not change with the port. */
const APP = "http://nextap.localhost";
const PAGE = "/owner/businesses/biz-test-001/pages/page-test-001";
const NOW = new Date("2026-12-12T10:00:00Z");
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
  // The sticky top bar is opaque: a blurred smudge of what scrolled under it reads as a broken picture.
  return `${faces.join("")}header{background:#fff!important;backdrop-filter:none!important}*,*::before,*::after{font-family:ShotLatin,ShotArabic,sans-serif!important;transition:none!important;animation:none!important;caret-color:transparent!important}`;
}

export async function openPhone(browser, { origin, locale, style }) {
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
      await route.fulfill({ response: await route.fetch({ url: origin + request.url().slice(APP.length), headers }) });
    } catch { await route.abort().catch(() => undefined); }
  });
  await context.addInitScript(({ language, css }) => {
    try { window.localStorage.setItem("nextap.owner.locale", language); } catch { /* a frame without storage */ }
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
  await page.clock.setFixedTime(NOW);
  page.setDefaultTimeout(20_000);
  return page;
}

/** Waits until requests, fonts, pictures and the layout have stopped changing. */
export async function settle(page) {
  await page.waitForLoadState("networkidle");
  for (const frame of page.frames()) {
    await frame.evaluate(async () => {
      await Promise.all([...document.fonts].filter((face) => face.family.startsWith("Shot")).map((face) => face.load()));
      await document.fonts.ready;
      await Promise.all([...document.images].filter((image) => image.loading !== "lazy").map((image) => image.decode().catch(() => undefined)));
    }).catch(() => undefined);
  }
  let before = "";
  let same = 0;
  for (let tries = 0; tries < 60 && same < 3; tries += 1) {
    await page.waitForTimeout(150);
    const now = await page.evaluate(() => `${document.body.innerText}|${[...document.querySelectorAll("[data-help]")].map((node) => JSON.stringify(node.getBoundingClientRect())).join()}`);
    same = now === before ? same + 1 : 0;
    before = now;
  }
}

export async function goTo(page, screen) {
  await page.goto(`${APP}${PAGE}/${screen}`);
  await page.locator('[data-testid="owner-main"], [data-testid="live-editor"], header').first().waitFor();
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

/** A side-menu marker is reached through the menu button on a phone. */
export async function reveal(page, anchor, where) {
  if (anchor.startsWith("nav.") && anchor !== "nav.menu" && !(await marked(page, anchor).isVisible())) {
    await (await findMarked(page, "nav.menu", where)).click();
    await settle(page);
  }
  return findMarked(page, anchor, where);
}
