// Shared helpers for the site-templates specs (picker, one-time pick, guest page, staff, classic parity): local ports, test
// identities, the owner-app routing the local proxy needs, catalog facts, evidence folders, console/network watching and the
// preview-dialog measurements. Excludes the assertions of any one scenario (each spec owns its own).
// Pointers: apps/owner/plan-template.tsx (picker), workers/phase1-foundation/src/domain/site-templates.ts (catalog),
// workers/phase1-foundation/src/domain/palette-colors.ts (readablePalette), tests/e2e/local-worker.ts (shared proxy).
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";
import { decodePng, nearWhiteInColumns } from "./png-pixels.mjs";
import { readablePalette } from "../../workers/phase1-foundation/src/domain/palette-colors";
import { siteTemplates, type SiteTemplate, type SiteTemplateGroup } from "../../workers/phase1-foundation/src/domain/site-templates";

export const WORKER = "http://127.0.0.1:8787";
export const OWNER_ORIGIN = "http://127.0.0.1:4194";
export const STAFF_ORIGIN = "http://127.0.0.1:4193";
export const BIZ = "biz-test-001";
export const PAGE = "page-test-001";
export const SLUG = "synthetic-profile";
export const ownerId = { "x-local-test-owner": "phase2-owner", "x-local-test-owner-email": "owner@example.test" };
export const staffId = { "x-local-test-staff": "test-admin" };
export const editorUrl = `${OWNER_ORIGIN}/owner/businesses/${BIZ}/pages/${PAGE}/pages?view=edit`;
/** Where the picker these specs drive is: Plan & usage (the page editor picks on its own style screen). */
export const pickerUrl = `${OWNER_ORIGIN}/owner/businesses/${BIZ}/pages/${PAGE}/usage`;

export type Lang = "en" | "ar";
export const GROUP_ORDER: SiteTemplateGroup[] = ["calm", "bold", "street", "bright"];
export const GROUP_NAMES: Record<Lang, Record<SiteTemplateGroup, string>> = {
  en: { calm: "Calm & classic", bold: "Playful & bold", street: "Street & poster", bright: "Bright & blue" },
  ar: { calm: "هادئ وكلاسيكي", bold: "مرح وجريء", street: "شارع وملصق", bright: "مشرق وأزرق" },
};
/** The order the owner brief fixes (the 38 templates, group by group): it is what "N of 38" and the next/previous arrows must follow. */
export const BRIEF_ORDER = [
  "classic", "espresso", "olive", "crumbs", "clay", "velvet", "chefgreen", "satori", "menublue", "candycart", "plum",
  "ember", "bakesale", "doughy", "checker", "neon", "garden", "honey", "paprika", "chocorange", "sprout", "freshprep",
  "records", "riot", "night", "crimson", "bunday", "streetyellow", "tangerine",
  "sky", "cobalt", "candy", "grape", "softserve", "sweetshop", "fiesta", "cookieblue", "cherrypink",
];
export const BRIEF_GROUP_SIZES: Record<SiteTemplateGroup, number> = { calm: 11, bold: 11, street: 7, bright: 9 }
/** How many templates the catalog has (the "N of 38" counter's total). */
export const TEMPLATE_COUNT = BRIEF_ORDER.length;

export const templateById = (id: string): SiteTemplate => {
  const found = siteTemplates.find((item) => item.id === id);
  if (!found) throw new Error(`template ${id} is not in the catalog`);
  return found;
};
export const templatesOf = (group: SiteTemplateGroup) => siteTemplates.filter((item) => item.group === group);
export const catalogOrder = () => GROUP_ORDER.flatMap((group) => templatesOf(group).map((item) => item.id));

/**
 * The --primary a guest page really shows: classic keeps site.css's own colour; every other template goes through
 * sitePalette(), whose readablePalette() darkens a main colour that misses a contrast pair. Catalog value and this one
 * differ for the templates whose `unchanged` is false, which is why the specs print both.
 */
export function expectedPrimary(id: string): { catalog: string; shown: string; adjusted: boolean } {
  const template = templateById(id);
  const catalog = template.colors.main.toLowerCase();
  if (id === "classic") return { catalog, shown: catalog, adjusted: false };
  const readable = readablePalette(template.colors.main, template.colors.accent);
  return { catalog, shown: readable.primary.toLowerCase(), adjusted: readable.primary.toLowerCase() !== catalog };
}

// Evidence ------------------------------------------------------------------------------------------------------------------
export const EVIDENCE_ROOT = process.env.TPL_EVIDENCE_DIR ?? "E:/nextap-evidence/templates-s6b";
export function evidenceDir(name: string) {
  const dir = `${EVIDENCE_ROOT}/${name}`;
  mkdirSync(dir, { recursive: true });
  return dir;
}
export function saveJson(name: string, file: string, value: unknown) {
  writeFileSync(`${evidenceDir(name)}/${file}.json`, JSON.stringify(value, null, 2));
}

// Console and network watching --------------------------------------------------------------------------------------------------
export type Finding = string;
/** Collects console errors, page errors, failed requests and HTTP 4xx/5xx of one page (iframes included). */
export function observe(page: Page): Finding[] {
  const findings: Finding[] = [];
  page.on("console", (message) => { if (message.type() === "error") findings.push(`console: ${message.text()}`); });
  page.on("pageerror", (error) => findings.push(`pageerror: ${error.message}`));
  page.on("requestfailed", (request) => {
    // A load the page itself cancelled (an iframe replaced mid-load, an aborted fetch) is not a failure.
    if (request.method() === "GET" && /ERR_ABORTED/.test(request.failure()?.errorText ?? "")) return;
    findings.push(`requestfailed: ${request.method()} ${new URL(request.url()).pathname} ${request.failure()?.errorText ?? ""}`);
  });
  page.on("response", (response) => { if (response.status() >= 400) findings.push(`http-${response.status()}: ${response.request().method()} ${new URL(response.url()).pathname}`); });
  return findings;
}
/** Fails with the list when any finding is not covered by the `allowed` patterns (the intended 404/409/abort checks). */
export function expectNoFindings(findings: Finding[], allowed: RegExp[] = []) {
  const unexpected = findings.filter((finding) => !allowed.some((pattern) => pattern.test(finding)));
  expect(unexpected, `unexpected console errors or failed requests:\n${unexpected.join("\n")}`).toEqual([]);
}

// Local proxy routing -------------------------------------------------------------------------------------------------------
/**
 * The shared proxy forwards the browser's Sec-Fetch-Site to the Worker, which refuses writes marked same-site as
 * cross_site_request. For writes only, this re-sends the request as same-origin with the same test identity.
 */
async function routeWrites(page: Page, identity: Record<string, string>) {
  await page.route(/https?:\/\/127\.0\.0\.1:419[34]\/(admin|owner|api)\//, async (route) => {
    const request = route.request();
    if (request.method() === "GET" || request.method() === "HEAD") return route.fallback();
    const url = new URL(request.url());
    const upstream = await route.fetch({ url: `${WORKER}${url.pathname}${url.search}`, headers: { ...request.headers(), ...identity, origin: WORKER, "sec-fetch-site": "same-origin" } });
    await route.fulfill({ response: upstream });
  });
}
/**
 * The preview iframe is an HTML request under /owner/, which the shared proxy hands to the dev server; the dev server's own
 * proxy then reaches the Worker without a test identity (401). This answers the preview route with the owner identity.
 * `delayMs` holds each preview back (slow-network tests); `counter.count` tells how many preview loads were requested.
 */
export async function routePreview(page: Page, options: { delayMs?: number; counter?: { count: number; urls: string[] } } = {}) {
  await routeEditorPreview(page);
  await page.route(/https?:\/\/127\.0\.0\.1:4194\/owner\/businesses\/[^/]+\/site-templates\/[^/]+\/preview/, async (route) => {
    const url = new URL(route.request().url());
    if (options.counter) { options.counter.count += 1; options.counter.urls.push(`${url.pathname}${url.search}`); }
    if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    try {
      const upstream = await route.fetch({ url: `${WORKER}${url.pathname}${url.search}`, headers: { ...route.request().headers(), ...ownerId } });
      await route.fulfill({ response: upstream });
    } catch {
      // The dialog moved on to another template (or closed) while this load was in flight: nothing is left to answer.
    }
  });
}
/**
 * The live editor's own draft preview iframe (/owner/businesses/:id/pages/:pageId/preview?ui=..) has the same local-only gap:
 * the dev server forwards the HTML request without the test identity. A real owner's browser sends its session with the
 * iframe request (same origin), so this is a test-harness route, not an app change. Preview media stays with proxyLocalWorker.
 */
async function routeEditorPreview(page: Page) {
  await page.route(/https?:\/\/127\.0\.0\.1:4194\/owner\/businesses\/[^/]+\/pages\/[^/]+\/preview(\?|$)/, async (route) => {
    const url = new URL(route.request().url());
    try {
      const upstream = await route.fetch({ url: `${WORKER}${url.pathname}${url.search}`, headers: { ...route.request().headers(), ...ownerId } });
      await route.fulfill({ response: upstream });
    } catch {
      // A reload still in flight when the editor replaces the frame or the test ends: nothing is left to answer.
    }
  });
}
/** Owner app routing: identity on reads, same-origin writes, and the preview route. */
export async function routeOwnerApp(page: Page, options: Parameters<typeof routePreview>[1] = {}) {
  await proxyLocalWorker(page, ownerId);
  await routeWrites(page, ownerId);
  await routePreview(page, options);
}
export async function routeStaffApp(page: Page) {
  await proxyLocalWorker(page, staffId);
  await routeWrites(page, staffId);
}

// Owner app navigation ------------------------------------------------------------------------------------------------------
export async function openEditor(page: Page, options: Parameters<typeof routePreview>[1] = {}) {
  await routeOwnerApp(page, options);
  await page.goto(pickerUrl);
  await expect(page.getByTestId("owner-main")).toHaveAttribute("data-page", "owner-usage", { timeout: 60_000 });
  await expect(page.locator("[data-template]").first()).toBeVisible({ timeout: 60_000 });
}
export async function setOwnerLanguage(page: Page, lang: Lang) {
  if (await page.evaluate(() => document.documentElement.lang) === lang) return;
  // The top bar's language button carries the language it switches to in its lang attribute.
  await page.locator(`button[lang="${lang}"]`).first().click();
  await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe(lang);
}
/** The picker card on the usage page (not the dialog): tabs `#picker-<group>-tab`, panel `#picker-<group>-panel`. */
export const cardTab = (page: Page, group: SiteTemplateGroup) => page.locator(`#picker-${group}-tab`);
export const cardSwatch = (page: Page, id: string) => page.locator(`#picker-${templateById(id).group}-panel [data-template="${id}"]`);
export const dialogOf = (page: Page) => page.locator("dialog[open]");
export const dialogSwatch = (page: Page, id: string) => dialogOf(page).locator(`[data-template="${id}"]`);
export const counterOf = (page: Page) => dialogOf(page).locator('[aria-live="polite"]').first();
export const nextButton = (page: Page, lang: Lang = "en") => dialogOf(page).getByRole("button", { name: lang === "ar" ? "القالب التالي" : "Next template" });
export const previousButton = (page: Page, lang: Lang = "en") => dialogOf(page).getByRole("button", { name: lang === "ar" ? "القالب السابق" : "Previous template" });
export const useButton = (page: Page, lang: Lang = "en") => dialogOf(page).getByRole("button", { name: lang === "ar" ? "استخدم هذا القالب" : "Use this template" });

/** Opens a template through its group tab and swatch on the card, exactly as a tap would. */
export async function openTemplate(page: Page, id: string) {
  await cardTab(page, templateById(id).group).click();
  await cardSwatch(page, id).click();
  await expect(dialogOf(page)).toHaveCount(1, { timeout: 10_000 });
}
export async function closeDialog(page: Page) {
  await page.keyboard.press("Escape");
  await expect(dialogOf(page)).toHaveCount(0, { timeout: 10_000 });
}

// Preview dialog measurements -----------------------------------------------------------------------------------------------
/** Waits until the dialog's iframe holds a finished page with text, whatever template it shows. */
export async function waitPreviewLoaded(page: Page, timeout = 30_000) {
  await expect.poll(() => page.evaluate(() => {
    const frame = document.querySelector<HTMLIFrameElement>("dialog[open] iframe");
    const doc = frame?.contentDocument;
    // After Next/Previous the iframe keeps the previous template's finished document until the new one commits, so the
    // document must be the one the src names (path and query), not just any finished page.
    const wanted = frame?.getAttribute("src") ?? "";
    const shown = doc ? `${doc.location.pathname}${doc.location.search}` : "";
    return Boolean(doc && wanted && shown === wanted && doc.readyState === "complete" && doc.body && doc.body.textContent?.trim());
  }), { timeout, intervals: [100, 200, 400], message: "the preview page never finished loading" }).toBe(true);
}
export interface FrameFacts { src: string; primary: string; isWide: boolean; lang: string; dir: string; scrollWidth: number; clientWidth: number }
export async function previewFacts(page: Page): Promise<FrameFacts> {
  return page.evaluate(() => {
    const frame = document.querySelector<HTMLIFrameElement>("dialog[open] iframe");
    const doc = frame?.contentDocument;
    if (!frame || !doc) throw new Error("no preview iframe in the open dialog");
    return {
      src: frame.getAttribute("src") ?? "",
      primary: getComputedStyle(doc.documentElement).getPropertyValue("--primary").trim().toLowerCase(),
      isWide: doc.documentElement.classList.contains("is-wide"),
      lang: doc.documentElement.lang, dir: doc.documentElement.dir,
      scrollWidth: doc.documentElement.scrollWidth, clientWidth: doc.documentElement.clientWidth,
    };
  });
}
export interface FrameBox { iframeWidth: number; iframeHeight: number; bodyWidth: number; bodyHeight: number; iframesInDialog: number; iframesInDocument: number }
/** The iframe's size against its dialog body (its parent), plus how many iframes the document and the dialog hold. */
export async function frameBox(page: Page): Promise<FrameBox> {
  return page.evaluate(() => {
    const frame = document.querySelector<HTMLIFrameElement>("dialog[open] iframe");
    const frameRect = frame?.getBoundingClientRect();
    const bodyRect = frame?.parentElement?.getBoundingClientRect();
    return {
      iframeWidth: Math.round(frameRect?.width ?? 0), iframeHeight: Math.round(frameRect?.height ?? 0),
      bodyWidth: Math.round(bodyRect?.width ?? 0), bodyHeight: Math.round(bodyRect?.height ?? 0),
      iframesInDialog: document.querySelectorAll("dialog iframe").length, iframesInDocument: document.querySelectorAll("iframe").length,
    };
  });
}
/** How many iframes the page holds right now (the live editor has its own preview, so tests compare against a baseline). */
export const iframeCount = (page: Page) => page.evaluate(() => document.querySelectorAll("iframe").length);

/**
 * Counts near-white pixels in the iframe's rightmost `columns` CSS px, from a real screenshot of that strip, plus the same
 * count in a strip 12 px further in as a reference (a template with a genuinely white element at its right edge shows in both).
 */
export async function rightEdgeWhite(page: Page, columns = 4): Promise<{ white: number; reference: number; sampledPixels: number }> {
  const box = await dialogOf(page).locator("iframe").boundingBox();
  if (!box || box.height < 1) return { white: -1, reference: -1, sampledPixels: 0 };
  const png = decodePng(await page.screenshot({ clip: { x: box.x + box.width - columns - 12, y: box.y, width: columns + 12, height: box.height } }));
  const scale = png.width / (columns + 12);
  const strip = Math.round(columns * scale);
  return {
    white: nearWhiteInColumns(png, png.width - strip, png.width),
    reference: nearWhiteInColumns(png, 0, strip),
    sampledPixels: strip * png.height,
  };
}

/** The smallest of width/height of each located element, in CSS px (tap-target audit). */
export async function boxSizes(locator: Locator) {
  return locator.evaluateAll((elements) => elements.map((element) => {
    const rect = element.getBoundingClientRect();
    return { id: element.getAttribute("data-template") ?? element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 30) ?? "", width: Math.round(rect.width * 10) / 10, height: Math.round(rect.height * 10) / 10 };
  }));
}

/** One line-count check for price elements, run inside a page: lines = vertical clusters of the element's text rects. */
export function priceLineReport(): Array<{ text: string; cls: string; lines: number }> {
  const result: Array<{ text: string; cls: string; lines: number }> = [];
  // Leaf price elements only: a container such as .deal-prices stacks the deal price over the struck "was" price by design
  // (flex column), so its own line count is 2 even when every price in it sits on one line. Its children are measured instead.
  const selector = '[class*="price"], .deal-was';
  const candidates = [...document.querySelectorAll<HTMLElement>(selector)].filter((element) => /\d/.test(element.textContent ?? "") && element.getClientRects().length > 0 && !element.querySelector(selector));
  for (const element of candidates) {
    const range = document.createRange();
    range.selectNodeContents(element);
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0).sort((a, b) => (a.top + a.bottom) - (b.top + b.bottom));
    let lines = 0;
    let lastCenter = -Infinity;
    for (const rect of rects) {
      const center = (rect.top + rect.bottom) / 2;
      if (center - lastCenter > rect.height * 0.6) { lines += 1; lastCenter = center; }
    }
    result.push({ text: (element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40), cls: element.className.toString().slice(0, 40), lines });
  }
  return result;
}

// Owner API reads used to prove what the screen shows is what is stored -----------------------------------------------------
export interface OwnerPalettes { canChooseTemplate: boolean; brand: { siteTemplateId: string | null; ownerTemplateChosenAt: string | null; revision: number } }
export async function ownerPalettes(page: Page): Promise<OwnerPalettes> {
  const response = await page.request.get(`${WORKER}/owner/businesses/${BIZ}/profile-palettes`, { headers: ownerId });
  expect(response.status(), "GET profile-palettes").toBe(200);
  return await response.json() as OwnerPalettes;
}
/** Specs that need a business that has not used its one pick fail here with the reason, instead of failing later on a symptom. */
export async function expectFreshBusiness(page: Page) {
  const palettes = await ownerPalettes(page);
  expect(palettes.canChooseTemplate, "this test needs a business that has not picked a template yet: run it on a fresh local worker (one Playwright run per file, --workers=1)").toBe(true);
}

// Guest page facts (published page or the preview route) ------------------------------------------------------------------------
export interface GuestFacts {
  primary: string; lang: string; dir: string; headingText: string; headingFamily: string; headingTransform: string;
  latinFaceRule: boolean; poppinsLoaded: boolean; arabicFaceRule: boolean; arabicLoaded: boolean; erroredFaces: string[];
  updateBackground: string | null; horizontalOverflowPx: number; hasUpdate: boolean;
}
/**
 * Reads what the guest page really shows for template `id`: its colour, heading font and whether the template's own font files
 * are declared and loaded (the Latin face is registered as 'Poppins', the Arabic one as 'NexTapHeadAr'), caps and trim line.
 */
export async function guestFacts(page: Page, id: string): Promise<GuestFacts> {
  const template = templateById(id);
  return page.evaluate(async ({ latinFile, arabicFile }) => {
    const family = (face: FontFace) => face.family.replace(/["']/g, "");
    if (latinFile) await document.fonts.load("600 20px Poppins", "Abc").catch(() => []);
    if (arabicFile) await document.fonts.load("600 20px NexTapHeadAr", "عربي").catch(() => []);
    await document.fonts.ready;
    const rules: string[] = [];
    for (const sheet of [...document.styleSheets]) {
      try { for (const rule of [...sheet.cssRules]) if (rule instanceof CSSFontFaceRule) rules.push(rule.cssText); } catch { /* cross-origin sheet */ }
    }
    const heading = document.querySelector<HTMLElement>(".site-hero-name, .section-title, h2.pop-sb, h1");
    const style = heading ? getComputedStyle(heading) : null;
    const update = document.querySelector<HTMLElement>(".update");
    const faces = [...document.fonts];
    return {
      primary: getComputedStyle(document.documentElement).getPropertyValue("--primary").trim().toLowerCase(),
      lang: document.documentElement.lang, dir: document.documentElement.dir,
      headingText: heading?.textContent?.trim().slice(0, 40) ?? "", headingFamily: style?.fontFamily ?? "", headingTransform: style?.textTransform ?? "",
      latinFaceRule: latinFile ? rules.some((rule) => rule.includes(latinFile)) : false,
      poppinsLoaded: faces.some((face) => family(face) === "Poppins" && face.status === "loaded"),
      arabicFaceRule: arabicFile ? rules.some((rule) => rule.includes(arabicFile) && rule.includes("NexTapHeadAr")) : false,
      arabicLoaded: faces.some((face) => family(face) === "NexTapHeadAr" && face.status === "loaded"),
      erroredFaces: faces.filter((face) => face.status === "error").map(family),
      // a template's trim line closes the light block under the quick actions
      updateBackground: update ? getComputedStyle(document.querySelector(".home-do")!, "::after").backgroundImage : null,
      horizontalOverflowPx: document.documentElement.scrollWidth - window.innerWidth,
      hasUpdate: Boolean(update),
    };
  }, { latinFile: template.latin?.file ?? null, arabicFile: template.arabic?.file ?? null });
}
