// Covers the report page that opens inside Telegram (apps/owner/report/) in a browser, as built: every tab, the days and the
// ranges, each empty state and refusal, the keyboard and a 320 px phone, in Arabic and English. Telegram's script and the Worker's answer are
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
  en: { offers: "Offers and gifts", how: "How people ordered", friday: "Friday 13 November", thursday: "Thursday 12 November", before: "The day before", after: "The day after",
    days7: "7 days", days30: "30 days", week: "8 November to 14 November", month: "16 October to 14 November", add: "Add a phone", see: "See these orders", retry: "Try again" },
  ar: { offers: "العروض والهدايا", how: "طريقة الطلب", friday: "الجمعة 13 نوفمبر", thursday: "الخميس 12 نوفمبر", before: "اليوم السابق", after: "اليوم التالي",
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
        if (!reply.status) return route.abort("internetdisconnected");
        return route.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) });
      }
      const name = url.pathname === "/report/" ? "/report/index.html" : url.pathname, body = files.get(name);
      return body === undefined ? route.fulfill({ status: 404 }) : route.fulfill({ contentType: name.endsWith(".html") ? "text/html" : name.endsWith(".css") ? "text/css" : "text/javascript", body });
    });
    await page.goto(`http://owner.test/report/?lang=${locale}${query}`);
  }
  const row = (name: string) => page.locator("button[aria-expanded]").filter({ hasText: name });
  const tab = (section: string) => page.locator(`#tab-${section}`);
  const title = () => page.getByRole("heading", { level: 2 });
  const tooOld = () => page.locator("[data-report-too-old]");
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
    // what to do first is at the start of the first tab, and only there
    await expectBrowser(page.locator("[data-report-todo]").first()).toHaveAttribute("data-report-todo", "waiting");
    await expectBrowser(page.locator("[data-report-next]")).toContainText(locale === "ar" ? "3 طلبات محجوزة" : "3 booked orders");
    await expectBrowser(page.locator("[data-report-sold-out]")).toBeVisible();
    // closed, the first tab fits in 1.6 screens
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(844 * 1.6);
    // the two closed lines open in place, one at a time
    for (const name of [t.offers, t.how]) {
      await row(name).click();
      await expectBrowser(row(name)).toHaveAttribute("aria-expanded", "true");
      await expectBrowser(page.locator("button[aria-expanded=true]")).toHaveCount(1);
    }
    await expectBrowser(page.locator("[data-report-more=how] li")).toHaveCount(3);
    await press(t.see);
    for (const [section, has] of [["lost", "[data-report-fake]"], ["late", "[data-report-usual]"], ["hours", "[data-report-todo=quiet]"]] as const) {
      await tab(section).click();
      await expectBrowser(page.getByRole("tab", { selected: true })).toHaveAttribute("id", `tab-${section}`);
      await expectBrowser(page.locator(`[data-report-hours=${section === "hours" ? "quiet" : section}]`)).toBeVisible();
      await expectBrowser(page.locator(has)).toBeVisible();
      await expectBrowser(page.locator("[data-report-todo=waiting]")).toHaveCount(0);
    }
    await tab("late").click();
    await press(t.add);
    expect(await page.evaluate(() => (window as unknown as { opened: string[] }).opened)).toEqual([
      "http://owner.test/owner/businesses/bayt-el-bon/pages/main-branch/order-history#sales/todo/orders", "http://owner.test/owner/businesses/bayt-el-bon/pages/main-branch/pager-devices"]);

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
  });

  it.each(["ar", "en"] as const)("says in %s that the day of an old message is too old, until another is picked", async (locale) => {
    const t = words[locale];
    for (const pick of [t.before, t.days7]) {
      await open(locale, "&day=2026-01-01");
      await expectBrowser(title()).toHaveText(t.friday);
      await expectBrowser(tooOld()).toHaveText(locale === "ar" ? "ذلك اليوم قديم ولا يمكن عرضه هنا. هذا تقرير أمس." : "That day is too old to show here. This is yesterday.");
      await press(pick);
      await expectBrowser(tooOld()).toHaveCount(0);
    }
    await open(locale, "&day=2026-12-25");
    await expectBrowser(title()).toHaveText(t.friday);
    await expectBrowser(tooOld()).toHaveCount(0);
  });

  it("puts each red number on its own bar", async () => {
    await open("en");
    await tab("late").click();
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

  it("shows today's waiting orders in red, before anything else, in both tabs", async () => {
    reply = { status: 200, body: reportPageCafe("today") };
    await open("en");
    await expectBrowser(page.locator("[data-report-todo]").first()).toHaveAttribute("data-report-todo", "pending");
    await expectBrowser(page.locator("[data-report-pending]")).toContainText("2 orders are waiting for an answer now, worth EGP 310.");
    await press("See today's orders");
    expect(await page.evaluate(() => (window as unknown as { opened: string[] }).opened)).toEqual(["http://owner.test/owner/businesses/bayt-el-bon/pages/main-branch/order-history"]);
    await tab("lost").click();
    await expectBrowser(page.locator("[data-report-pending]")).toBeVisible();
    // what was pushed off the first tab is in its own
    await expectBrowser(page.locator("[data-report-todo=waiting]")).toBeVisible();
  });

  it.each(["ar", "en"] as const)("says why there is nothing to show in %s", async (locale) => {
    const said = { empty: ["none", "لم تصل طلبات في هذا اليوم.", "No orders came on this day."], dayoff: ["closed", "كان المكان مغلقًا في هذا اليوم.", "You were closed on this day."], new: ["new", "لا توجد طلبات بعد.", "No orders yet."] };
    for (const [state, [why, ar, en]] of Object.entries(said)) {
      reply = { status: 200, body: reportPageCafe(state) };
      await open(locale);
      await expectBrowser(page.locator(`[data-report-empty=${why}]`)).toContainText(locale === "ar" ? ar! : en!);
      await expectBrowser(page.getByRole("tab")).toHaveCount(0);
      await expectBrowser(page.locator("[data-report-todo=waiting]")).toHaveCount(state === "new" ? 0 : 1);
    }
    expect(errors).toEqual([]);
  });

  it("says there is no internet, and reads again", async () => {
    await open("en");
    await expectBrowser(title()).toBeVisible();
    reply = { status: 0, body: null };
    await open("en");
    await expectBrowser(page.getByRole("alert")).toContainText("There is no internet.");
    reply = { status: 200, body: reportPageCafe() };
    // the phone itself says it is offline: nothing is asked
    sent = [];
    await page.context().setOffline(true);
    await press(words.en.retry);
    await expectBrowser(page.getByRole("alert")).toContainText("There is no internet.");
    expect(sent).toEqual([]);
    await page.context().setOffline(false);
    await press(words.en.retry);
    await expectBrowser(title()).toHaveText(words.en.friday);
  });

  it.each(["ar", "en"] as const)("moves between the tabs with the arrow keys in %s", async (locale) => {
    await open(locale);
    const along = locale === "ar" ? "ArrowLeft" : "ArrowRight", back = locale === "ar" ? "ArrowRight" : "ArrowLeft";
    await tab("sales").focus();
    for (const [key, section] of [[along, "lost"], [along, "late"], [back, "lost"], ["End", "hours"], [along, "sales"], [back, "hours"], ["Home", "sales"], [along, "lost"]] as const) {
      await page.keyboard.press(key);
      await expectBrowser(tab(section)).toBeFocused();
      await expectBrowser(tab(section)).toHaveAttribute("aria-selected", "true");
    }
    // one stop for all the tabs, then the topic, then the first hour of its drawing, and pressing that reads it
    await expectBrowser(page.locator("[role=tab][tabindex='0']")).toHaveCount(1);
    await page.keyboard.press("Tab");
    await expectBrowser(page.getByRole("tabpanel")).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await expectBrowser(page.locator("[data-report-hours=lost] [aria-live]")).toContainText(locale === "ar" ? "9 ص" : "9 AM");
  });

  it.each(["ar", "en"] as const)("never scrolls sideways on a 320 px phone in %s", async (locale) => {
    const t = words[locale];
    for (const [state, query] of [["", ""], ["", "&range=7"], ["", "&range=30"], ["today", ""], ["empty", ""], ["new", ""]] as const) {
      reply = { status: 200, body: reportPageCafe(state) };
      await open(locale, query, 320);
      await expectBrowser(page.locator("h1")).toBeVisible();
      expect(await sideways(), `${state} ${query}`).toBe(0);
      if (state === "empty" || state === "new") continue;
      for (const name of [t.offers, t.how]) { await row(name).click(); expect(await sideways(), `${state} ${query} ${name}`).toBe(0); }
      for (const section of ["lost", "late", "hours"]) { await tab(section).click(); expect(await sideways(), `${state} ${query} ${section}`).toBe(0); }
    }
  });

  it.each([["ar", 320], ["en", 320], ["ar", 390], ["en", 390]] as const)("never scrolls sideways with text twice as large in %s at %i px", async (locale, width) => {
    const t = words[locale];
    for (const query of ["", "&range=30"]) {
      await open(locale, query, width);
      await expectBrowser(page.locator("h1")).toBeVisible();
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      for (const name of [t.offers, t.how]) { await row(name).click(); expect(await sideways(), `${query} ${name}`).toBe(0); }
      for (const section of ["lost", "late", "hours"]) { await tab(section).click(); expect(await sideways(), `${query} ${section}`).toBe(0); }
    }
  });
});
