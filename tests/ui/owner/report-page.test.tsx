// Covers the report page that opens inside Telegram (apps/owner/report/) in a browser, as built: every place and the
// way between them, the days and the ranges, each empty state and refusal, the keyboard, a 320 px phone and very large text, in Arabic and English. Telegram's script and the Worker's answer are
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
  en: { friday: "Yesterday, Fri 13 Nov", thursday: "Thu 12 Nov", today: "Today, Sat 14 Nov", before: /^The day before/, after: /^The day after/, last7: "Last 7 days", last30: "Last 30 days",
    money: "Yesterday’s sales", money7: "Sales of the last 7 days", phone: "Add the second phone", retry: "Try again" },
  ar: { friday: "أمس، الجمعة 13 نوفمبر", thursday: "الخميس 12 نوفمبر", today: "اليوم، السبت 14 نوفمبر", before: /^اليوم السابق/, after: /^اليوم التالي/, last7: "آخر 7 أيام", last30: "آخر 30 يومًا",
    money: "مبيعات أمس", money7: "مبيعات آخر 7 أيام", phone: "أضف الهاتف الثاني", retry: "أعد المحاولة" },
};
const PLACES = ["summary", "sales", "lost", "late", "hours"] as const, PAGE = "http://owner.test/owner/businesses/bayt-el-bon/pages/main-branch";

describe("the report page in Telegram", () => {
  let browser: Browser, page: Page, files = new Map<string, string | Buffer>(), reply: { status: number; body: unknown }, sent: unknown[] = [], inTelegram = true, errors: string[] = [];

  beforeAll(async () => {
    // as shipped: the test run's own NODE_ENV would build the dev page, which shows the example café
    const was = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const built = await build({ configFile: false, root, logLevel: "silent", plugins: [react(), tailwindAppSources(reportRoot, "report"), tailwindcss()],
      resolve: { alias: { "@": path.resolve(".") } }, publicDir: false, build: { write: false, rollupOptions: { input: { report: path.join(reportRoot, "index.html") } } } }) as RollupOutput;
    process.env.NODE_ENV = was;
    files = new Map(built.output.map((file) => [`/${file.fileName}`, file.type === "chunk" ? file.code : typeof file.source === "string" ? file.source : Buffer.from(file.source)]));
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
        ? route.fulfill({ contentType: "text/javascript", body: `window.opened=[];window.Telegram={WebApp:{initData:"signed",ready(){},expand(){},openLink(url){window.opened.push(url)},BackButton:{show(){window.back=true},hide(){window.back=false},onClick(go){window.goBack=go},offClick(){}}}}` }) : route.abort();
      if (url.pathname === "/telegram/report") {
        sent.push([route.request().method(), route.request().postDataJSON()]);
        if (!reply.status) return route.abort("internetdisconnected");
        return route.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) });
      }
      const name = url.pathname === "/report/" ? "/report/index.html" : url.pathname, body = files.get(name);
      return body === undefined ? route.fulfill({ status: 404 }) : route.fulfill({ contentType: name.endsWith(".html") ? "text/html" : name.endsWith(".css") ? "text/css" : name.endsWith(".woff2") ? "font/woff2" : "text/javascript", body });
    });
    await page.goto(`http://owner.test/report/?lang=${locale}${query}`);
  }
  const tab = (place: string) => page.locator(`#tab-${place}`);
  const days = () => page.locator("[data-report-days]");
  const control = () => page.locator("button[aria-controls=report-days]");
  const answer = () => page.getByRole("heading", { level: 2 });
  const idea = (id: string) => page.locator(`[data-report-idea=${id}]`);
  const tooOld = () => page.locator("[data-report-too-old]");
  const opened = () => page.evaluate(() => (window as unknown as { opened: string[] }).opened);
  const press = (name: string | RegExp) => page.getByRole("button", typeof name === "string" ? { name, exact: true } : { name }).click();
  const pick = (name: string) => page.locator("#report-days button").filter({ hasText: name }).click();
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  it("ships no example café", () => {
    for (const [name, text] of files) expect(text.includes("bayt-el-bon") || text.includes("Bayt El Bon"), name).toBe(false);
  });

  it.each(["ar", "en"] as const)("walks the page in %s", async (locale) => {
    const t = words[locale];
    reply = { status: 200, body: reportPageCafe("ideas") };
    await open(locale);
    await expectBrowser(days()).toHaveText(t.friday);
    await expectBrowser(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    expect(sent).toEqual([["POST", { initData: "signed" }]]);
    // the summary: the money, a row for each area, the coming day, no suggestion, and all of it on one screen
    await expectBrowser(answer()).toHaveText(t.money);
    await expectBrowser(page.locator("[data-report-money]")).toContainText("6,754");
    await expectBrowser(page.locator("[data-report-row]")).toHaveCount(4);
    await expectBrowser(page.locator("[data-report-next]")).toContainText(locale === "ar" ? "3 طلبات محجوزة" : "3 orders booked");
    await expectBrowser(page.locator("[data-report-idea]")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(844);
    // each row opens its area, from its start, and Telegram's Back returns
    for (const [area, has, suggestion] of [["sales", "[data-report-attention]", "night-sales"], ["lost", "[data-report-lost=orders] li", "night-lost"], ["hours", "[data-report-empty-hours='2']", "night-hours"]] as const) {
      await page.locator(`[data-report-row=${area}]`).click();
      await expectBrowser(page.getByRole("tab", { selected: true })).toHaveAttribute("id", `tab-${area}`);
      await expectBrowser(page.getByRole("tabpanel")).toBeFocused();
      await expectBrowser(page.locator(has).first()).toBeVisible();
      await expectBrowser(page.locator("[data-report-idea]")).toHaveCount(1);
      await expectBrowser(idea(suggestion)).toBeVisible();
      await expectBrowser(page.locator("[data-report-money]")).toHaveCount(0);
      await page.evaluate(() => { window.scrollTo(0, 400); (window as unknown as { goBack: () => void }).goBack(); });
      await expectBrowser(tab("summary")).toHaveAttribute("aria-selected", "true");
      expect(await page.evaluate(() => [window.scrollY, (window as unknown as { back: boolean }).back])).toEqual([0, false]);
    }
    // Late asks for the same as Lost, so it leads there
    await tab("late").click();
    await expectBrowser(page.locator("[data-report-waits] li")).toHaveCount(6);
    await expectBrowser(page.locator("[data-report-idea]")).toHaveCount(0);
    await page.locator("[data-report-to-lost] button").click();
    await expectBrowser(idea("night-lost")).toBeInViewport();
    await press(t.phone);
    expect(await opened()).toEqual([`${PAGE}/pager-devices`]);
    expect(await page.locator("main").innerText()).not.toMatch(/[٠-٩]/);
    expect(errors).toEqual([]);
  });

  it.each(["ar", "en"] as const)("moves between days and ranges in %s, on one read", async (locale) => {
    const t = words[locale];
    await open(locale);
    await expectBrowser(page.locator("#report-days")).toHaveCount(0);
    await control().click();
    await expectBrowser(control()).toHaveAttribute("aria-expanded", "true");
    await press(t.before);
    await expectBrowser(days()).toHaveText(t.thursday);
    await press(t.after);
    await press(t.after);
    await expectBrowser(days()).toHaveText(t.today);
    await expectBrowser(page.getByRole("button", { name: t.after })).toBeDisabled();
    for (const name of [t.last7, t.last30]) {
      await pick(name);
      await expectBrowser(days()).toHaveText(name);
      // it closes, and the keyboard is back on it
      await expectBrowser(page.locator("#report-days")).toHaveCount(0);
      await expectBrowser(control()).toBeFocused();
      await tab("summary").click();
      await expectBrowser(page.locator("[data-report-change]")).toBeVisible();
      for (const place of PLACES) { await tab(place).click(); expect(await page.locator("main").innerText()).not.toMatch(/yesterday|أمس|[٠-٩]/i); }
      await control().click();
    }
    await page.keyboard.press("Escape");
    await expectBrowser(page.locator("#report-days")).toHaveCount(0);
    // the place stays when the days change; a day's bar opens that day
    await expectBrowser(tab("hours")).toHaveAttribute("aria-selected", "true");
    await open(locale);
    await tab("sales").click();
    await page.locator("[data-report-bars=day] button").nth(12).click();
    await expectBrowser(days()).toHaveText(t.thursday);
    expect(sent).toHaveLength(2);
  });

  it("opens the day or range of its address", async () => {
    await open("en", "&day=2026-11-08");
    await expectBrowser(days()).toHaveText("Sun 8 Nov");
    await expectBrowser(answer()).toHaveText("Sunday’s sales");
    await open("en", "&range=7");
    await expectBrowser(answer()).toHaveText(words.en.money7);
  });

  it.each(["ar", "en"] as const)("says in %s that the day of an old message is too old, until another is picked", async (locale) => {
    const t = words[locale];
    await open(locale, "&day=2026-01-01");
    await expectBrowser(days()).toHaveText(t.friday);
    await expectBrowser(tooOld()).toHaveText(locale === "ar" ? "ذلك اليوم قديم ولا يمكن عرضه هنا. هذا تقرير أمس." : "That day is too old to show here. This is yesterday.");
    await control().click();
    await press(t.before);
    await expectBrowser(tooOld()).toHaveCount(0);
    await open(locale, "&day=2026-12-25");
    await expectBrowser(days()).toHaveText(t.friday);
    await expectBrowser(tooOld()).toHaveCount(0);
  });

  it("puts each red number on its own bar", async () => {
    await open("en");
    await tab("late").click();
    const gaps = await page.locator("[data-report-hours=late] .text-destructive").evaluateAll((numbers) => numbers.map((number) => Math.round(number.parentElement!.getBoundingClientRect().top - number.getBoundingClientRect().bottom)));
    expect(gaps).toEqual([0, 0, 0]);
  });

  it("lists a range's newest lost orders and how many more, and an older answer's by reason", async () => {
    await open("en", "&range=30");
    await tab("lost").click();
    await expectBrowser(page.locator("[data-report-lost=orders] li")).toHaveCount(6);
    await expectBrowser(page.locator("[data-report-lost=orders]")).toContainText("And 22 more orders");
    reply = { status: 200, body: reportPageCafe("older") };
    await open("en");
    await tab("lost").click();
    await expectBrowser(page.locator("[data-report-lost=groups] li")).toHaveText(["Cancelled2EGP 335", "Nobody answered1EGP 115"]);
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
    await expectBrowser(days()).toHaveText(words[locale].friday);
    // not from Telegram: nothing is asked
    inTelegram = false; sent = [];
    await open(locale);
    await expectBrowser(page.getByRole("alert")).toContainText(locale === "ar" ? "افتح هذه الصفحة من البوت في تيليجرام." : "Open this page from the bot in Telegram.");
    expect(sent).toEqual([]);
  });

  it("shows today's waiting orders before the rows of the summary, and in Lost", async () => {
    reply = { status: 200, body: reportPageCafe("today") };
    await open("en");
    await expectBrowser(page.locator("[data-report-pending]")).toContainText("2 orders are waiting for an answer now, worth EGP 310.");
    const top = (selector: string) => page.locator(selector).first().evaluate((found) => found.getBoundingClientRect().top);
    expect(await top("[data-report-pending]")).toBeLessThan(await top("[data-report-row]"));
    await press("See today’s orders");
    expect(await opened()).toEqual([`${PAGE}/order-history`]);
    await tab("lost").click();
    await expectBrowser(page.locator("[data-report-pending]")).toBeVisible();
    await expectBrowser(answer()).toHaveText("1 order was lost so far today, worth EGP 95.");
  });

  it("says a good day quietly, with nothing to suggest", async () => {
    reply = { status: 200, body: reportPageCafe("fine") };
    await open("en");
    for (const area of ["lost", "late"]) await expectBrowser(page.locator(`[data-report-row=${area}]`)).toContainText("None");
    for (const [area, text] of [["lost", "No order was lost."], ["late", "No order waited more than 5 minutes for a reply."]] as const) {
      await tab(area).click();
      await expectBrowser(answer()).toHaveText(text);
      await expectBrowser(page.locator(`[data-report-hours=${area}]`)).toBeVisible();
      await expectBrowser(page.locator("[data-report-idea], [data-report-to-lost]")).toHaveCount(0);
    }
  });

  it("says an old day by its number of orders, as its money and times were not saved", async () => {
    reply = { status: 200, body: reportPageCafe("old") };
    await open("en");
    await expectBrowser(answer()).toHaveText("Yesterday’s orders");
    await expectBrowser(page.locator("[data-report-money]")).toContainText("46");
    await expectBrowser(page.locator("[data-report-money]")).not.toContainText("EGP");
    await expectBrowser(page.locator("[data-report-row=late]")).toContainText("Not known");
    await tab("late").click();
    await expectBrowser(answer()).toHaveText("The times of these orders were not saved.");
  });

  it.each(["ar", "en"] as const)("says why there is nothing to show in %s", async (locale) => {
    const said = { empty: ["none", "لم تصل طلبات في هذا اليوم.", "No orders came on this day."], dayoff: ["closed", "كان المكان مغلقًا في هذا اليوم.", "You were closed on this day."], new: ["new", "لا توجد طلبات بعد.", "No orders yet."] };
    for (const [state, [why, ar, en]] of Object.entries(said)) {
      reply = { status: 200, body: reportPageCafe(state) };
      await open(locale);
      await expectBrowser(page.locator(`[data-report-empty=${why}]`)).toContainText(locale === "ar" ? ar! : en!);
      await expectBrowser(page.getByRole("tab")).toHaveCount(0);
      // other days can still be opened, but a place with no order yet has none
      await expectBrowser(control()).toHaveCount(state === "new" ? 0 : 1);
    }
    expect(errors).toEqual([]);
  });

  it("says there is no internet, and reads again", async () => {
    await open("en");
    await expectBrowser(days()).toBeVisible();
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
    await expectBrowser(days()).toHaveText(words.en.friday);
  });

  it.each(["ar", "en"] as const)("moves between the tabs with the arrow keys in %s", async (locale) => {
    await open(locale);
    const along = locale === "ar" ? "ArrowLeft" : "ArrowRight", back = locale === "ar" ? "ArrowRight" : "ArrowLeft";
    await tab("summary").focus();
    for (const [key, place] of [[along, "sales"], [along, "lost"], [back, "sales"], ["End", "hours"], [along, "summary"], [back, "hours"], ["Home", "summary"], [along, "sales"], [along, "lost"]] as const) {
      await page.keyboard.press(key);
      await expectBrowser(tab(place)).toBeFocused();
      await expectBrowser(tab(place)).toHaveAttribute("aria-selected", "true");
    }
    // one stop for all the tabs, then the place, then the first hour of its drawing, and pressing that reads it
    await expectBrowser(page.locator("[role=tab][tabindex='0']")).toHaveCount(1);
    await page.keyboard.press("Tab");
    await expectBrowser(page.getByRole("tabpanel")).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await expectBrowser(page.locator("[data-report-hours=lost] [aria-live]")).toContainText(locale === "ar" ? "9\u00a0صباحًا" : "9\u00a0AM");
  });

  it("keeps the tabs at the top, each at least 44 px", async () => {
    await open("ar");
    await tab("sales").click();
    await page.evaluate(() => window.scrollTo(0, 500));
    const boxes = await page.getByRole("tab").evaluateAll((tabs) => tabs.map((each) => { const { top, width, height } = each.getBoundingClientRect(); return [top, width >= 44, height >= 44]; }));
    expect(boxes).toEqual(PLACES.map(() => [0, true, true]));
  });

  /** Every place, and the date control open, at the width and text size set before. */
  async function neverSideways(name: string) {
    await control().click();
    expect(await sideways(), `${name} days`).toBe(0);
    for (const place of PLACES) { await tab(place).click(); expect(await sideways(), `${name} ${place}`).toBe(0); }
  }

  it.each(["ar", "en"] as const)("never scrolls sideways on a 320 px phone in %s", async (locale) => {
    for (const [state, query] of [["ideas", ""], ["", "&range=7"], ["", "&range=30"], ["today", ""], ["empty", ""], ["new", ""]] as const) {
      reply = { status: 200, body: reportPageCafe(state) };
      await open(locale, query, 320);
      await expectBrowser(page.locator("h1")).toBeVisible();
      expect(await sideways(), `${state} ${query}`).toBe(0);
      if (state !== "empty" && state !== "new") await neverSideways(`${state} ${query}`);
    }
  });

  it.each([["ar", 320], ["en", 320], ["ar", 390], ["en", 390]] as const)("never scrolls sideways with text twice as large in %s at %i px", async (locale, width) => {
    for (const query of ["", "&range=30"]) {
      await open(locale, query, width);
      await expectBrowser(page.locator("h1")).toBeVisible();
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await neverSideways(query);
    }
  });
});
