// Covers the report page that opens inside Telegram (apps/owner/report/) in a browser, as built: every row, the days and the
// ranges, each refusal, the keyboard and a 320 px phone, in Arabic and English. Telegram's script and the Worker's answer are
// stand-ins; the café is tests/fixtures/report-page-cafe.ts.
import path from "node:path";
import { chromium, expect as expectBrowser, type Browser, type Page } from "@playwright/test";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { RollupOutput } from "rollup";
import { build } from "vite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { tailwindAppSources } from "@/apps/shared/tailwind-sources";
import { reportPageCafe } from "../../fixtures/report-page-cafe";

type Locale = "en" | "ar";
const root = path.resolve("apps/owner"), reportRoot = path.join(root, "report");
const words = {
  en: { late: "Late orders", lost: "Lost orders", sales: "Sales", hours: "Busy and quiet hours", friday: "Friday 13 November", thursday: "Thursday 12 November", before: "The day before", after: "The day after",
    days7: "7 days", days30: "30 days", week: "8 November to 14 November", month: "16 October to 14 November", add: "Add a phone", see: "See these orders", retry: "Try again" },
  ar: { late: "الطلبات المتأخرة", lost: "الطلبات الضائعة", sales: "المبيعات", hours: "ساعات الزحام والهدوء", friday: "الجمعة 13 نوفمبر", thursday: "الخميس 12 نوفمبر", before: "اليوم السابق", after: "اليوم التالي",
    days7: "7 أيام", days30: "30 يومًا", week: "8 نوفمبر إلى 14 نوفمبر", month: "16 أكتوبر إلى 14 نوفمبر", add: "أضف هاتفًا", see: "شاهد هذه الطلبات", retry: "أعد المحاولة" },
};

describe("the report page in Telegram", () => {
  let browser: Browser, page: Page, files = new Map<string, string>(), reply: { status: number; body: unknown }, sent: unknown[] = [], inTelegram = true, errors: string[] = [];

  beforeAll(async () => {
    // as shipped: the test run's own NODE_ENV would build the dev page, which shows the example café
    const was = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const built = await build({ configFile: false, root, logLevel: "silent", plugins: [react(), tailwindAppSources(reportRoot, "report"), tailwindcss()],
      resolve: { alias: { "@": path.resolve(".") } }, publicDir: false, build: { write: false, rollupOptions: { input: { report: path.join(reportRoot, "index.html") } } } }) as RollupOutput;
    process.env.NODE_ENV = was;
    files = new Map(built.output.map((file) => [`/${file.fileName}`, file.type === "chunk" ? file.code : String(file.source)]));
    browser = await chromium.launch();
  });
  afterAll(async () => { await browser?.close(); });
  beforeEach(() => { reply = { status: 200, body: reportPageCafe() }; sent = []; inTelegram = true; errors = []; });

  async function open(locale: Locale, query = "", width = 390) {
    await page?.context().close();
    page = await (await browser.newContext({ viewport: { width, height: 844 } })).newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.host === "telegram.org") return inTelegram
        ? route.fulfill({ contentType: "text/javascript", body: `window.opened=[];window.Telegram={WebApp:{initData:"signed",ready(){},expand(){},openLink(url){window.opened.push(url)}}}` }) : route.abort();
      if (url.pathname === "/telegram/report") {
        sent.push([route.request().method(), route.request().postDataJSON()]);
        return route.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) });
      }
      const name = url.pathname === "/report/" ? "/report/index.html" : url.pathname, body = files.get(name);
      return body === undefined ? route.fulfill({ status: 404 }) : route.fulfill({ contentType: name.endsWith(".html") ? "text/html" : name.endsWith(".css") ? "text/css" : "text/javascript", body });
    });
    await page.goto(`http://owner.test/report/?lang=${locale}${query}`);
  }
  const row = (name: string) => page.locator("button[aria-expanded]").filter({ hasText: name });
  const title = () => page.getByRole("heading", { level: 2 });
  const press = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  it("ships no example café", () => {
    for (const [name, text] of files) expect(text.includes("bayt-el-bon") || text.includes("Bayt El Bon"), name).toBe(false);
  });

  it.each(["ar", "en"] as const)("walks the page in %s", async (locale) => {
    const t = words[locale];
    await open(locale);
    await expectBrowser(title()).toHaveText(t.friday);
    await expectBrowser(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    expect(sent).toEqual([["POST", { initData: "signed" }]]);
    await expectBrowser(page.locator("[data-report-todo=waiting]")).toBeVisible();
    // closed, it fits in a screen and a half
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(844 * 1.5);

    // one row open at a time
    for (const [name, has] of [[t.sales, "[data-report-unsold]"], [t.lost, "[data-report-hours=lost]"], [t.late, "[data-report-hours=late]"], [t.hours, "[data-report-hours=quiet]"]] as const) {
      await row(name).click();
      await expectBrowser(row(name)).toHaveAttribute("aria-expanded", "true");
      await expectBrowser(page.locator("button[aria-expanded=true]")).toHaveCount(1);
      await expectBrowser(page.locator(has)).toBeVisible();
    }
    await row(t.late).click();
    await press(t.add);
    await press(t.see);
    expect(await page.evaluate(() => (window as unknown as { opened: string[] }).opened)).toEqual([
      "http://owner.test/owner/businesses/bayt-el-bon/pages/main-branch/pager-devices", "http://owner.test/owner/businesses/bayt-el-bon/pages/main-branch/order-history#sales/todo/orders"]);

    await press(t.before);
    await expectBrowser(title()).toHaveText(t.thursday);
    await press(t.after);
    await expectBrowser(title()).toHaveText(t.friday);
    await press(t.after);
    await expectBrowser(page.getByRole("button", { name: t.after })).toBeDisabled();
    await press(t.days7);
    await expectBrowser(title()).toHaveText(t.week);
    await expectBrowser(page.locator("[data-sales-compared]")).toBeVisible();
    await press(t.days30);
    await expectBrowser(title()).toHaveText(t.month);
    // all of it was one read, and no Arabic digit is left beside the 1 2 3 ones
    expect(sent).toHaveLength(1);
    expect(await page.locator("main").innerText()).not.toMatch(/[٠-٩]/);
    expect(errors).toEqual([]);
  });

  it("opens the day or range of its address", async () => {
    await open("en", "&day=2026-11-08");
    await expectBrowser(title()).toHaveText("Sunday 8 November");
    await open("en", "&range=7");
    await expectBrowser(title()).toHaveText(words.en.week);
    await open("en", "&day=2026-01-01");
    await expectBrowser(title()).toHaveText(words.en.friday);
  });

  it("puts each red number on its own bar", async () => {
    await open("en");
    await row(words.en.late).click();
    const gaps = await page.locator("[data-report-hours=late] .text-destructive").evaluateAll((numbers) => numbers.map((number) => Math.round(number.parentElement!.getBoundingClientRect().top - number.getBoundingClientRect().bottom)));
    expect(gaps).toEqual([0, 0, 0]);
  });

  it.each(["ar", "en"] as const)("says each refusal in %s, with what to do", async (locale) => {
    const said = {
      401: { ar: "افتح التقرير مرة أخرى من تيليجرام.", en: "Open the report again from Telegram." }, 403: { ar: "اربط حساب تيليجرام", en: "Link this Telegram" },
      409: { ar: "هذه الصفحة لا تستقبل طلبات.", en: "This page takes no orders." }, 429: { ar: "حاول مرة أخرى بعد دقيقة.", en: "Try again in a minute." }, 500: { ar: "تعذّر تحميل التقرير.", en: "Couldn't load your report." },
    };
    for (const [status, text] of Object.entries(said)) {
      reply = { status: Number(status), body: { error: "x" } };
      await open(locale);
      await expectBrowser(page.getByRole("alert")).toContainText(text[locale]);
      await expectBrowser(page.getByRole("button", { name: words[locale].retry })).toHaveCount(["429", "500"].includes(status) ? 1 : 0);
    }
    // the last one was a failure: Try again reads once more
    reply = { status: 200, body: reportPageCafe() };
    await press(words[locale].retry);
    await expectBrowser(title()).toHaveText(words[locale].friday);
    // not from Telegram: nothing is asked
    inTelegram = false; sent = [];
    await open(locale);
    await expectBrowser(page.getByRole("alert")).toContainText(locale === "ar" ? "افتح هذه الصفحة من البوت في تيليجرام." : "Open this page from the bot in Telegram.");
    expect(sent).toEqual([]);
  });

  it("works with the keyboard alone", async () => {
    await open("en");
    await row(words.en.lost).focus();
    await page.keyboard.press("Enter");
    await expectBrowser(row(words.en.lost)).toHaveAttribute("aria-expanded", "true");
    // the next stop is the first hour of its drawing, and pressing it reads it
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await expectBrowser(page.locator("[data-report-hours=lost] [aria-live]")).toContainText("9 AM");
    await row(words.en.lost).focus();
    await page.keyboard.press("Space");
    await expectBrowser(page.locator("button[aria-expanded=true]")).toHaveCount(0);
  });

  it.each(["ar", "en"] as const)("never scrolls sideways on a 320 px phone in %s", async (locale) => {
    const t = words[locale];
    for (const query of ["", "&range=7", "&range=30"]) {
      await open(locale, query, 320);
      await expectBrowser(title()).toBeVisible();
      for (const name of [t.sales, t.lost, t.late, t.hours]) { await row(name).click(); expect(await sideways(), `${query} ${name}`).toBe(0); }
    }
  });
});
