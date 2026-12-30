// Covers Sales and Order history by plan (part 1) on all six plans, in English and Arabic: the short answer without Pro (7
// days, 3 items, the rest named as locked), this phone's own older orders kept out of view, no download and no reminder
// without Pro, advice without its guest lists on tier 2 Pro, regular customers from tier 3, tier 1's lock, and older numbers
// back on the next open once Pro is on. The real screens run in a browser; the Worker's answers are stubbed, the short Sales
// one made by the Worker's own code (domain/plan-sales-view.ts). Every amount and name here is made up and different, so an
// older one that slips through is seen.
import path from "node:path";
import { chromium, expect as expectBrowser, type Browser, type Page } from "@playwright/test";
import { build } from "esbuild";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { shortSum, type SalesData, type ServerSalesDay } from "@/apps/owner/order-history/sales";
import { getEntitlements, planHasProFeature, proFeatures } from "@/workers/phase1-foundation/src/domain/entitlements";
import { shortSales } from "@/workers/phase1-foundation/src/domain/plan-sales-view";

const TODAY = "2026-12-30", NOON = Date.parse(`${TODAY}T10:00:00Z`), DAY_MS = 86_400_000;
const dayAt = (age: number) => new Date(NOON - age * DAY_MS).toISOString().slice(0, 10);
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type Locale = "en" | "ar";
type Plan = { tier: 1 | 2 | 3; pro: boolean; name: string };
const plans: Plan[] = ([1, 2, 3] as const).flatMap((tier) => [false, true].map((pro) => ({ tier, pro, name: `T${tier}${pro ? " Pro" : ""}` })));
const plan = (name: string) => plans.find((one) => one.name === name)!;

/** One day of sales: a priced order an hour, each of its own item. */
function salesDay(age: number, items: Array<[name: string, quantity: number, minor: number]>, confirmed = items.length): ServerSalesDay {
  const total = items.reduce((sum, [, , minor]) => sum + minor, 0), byHour = new Array<number>(24).fill(0);
  byHour[12] = confirmed;
  const none = (): [number, Record<string, number>] => [0, {}];
  return { day: dayAt(age), orders: confirmed, confirmed, cancelled: 0, ignored: 0, byHour, confirmSeconds: 90,
    sales: { total: { EGP: total }, unpriced: 0, hours: { EGP: { 12: total } }, count: { 12: confirmed }, lost: { cancelled: none(), ignored: none(), waiting: none() },
      modes: { dine_in: [confirmed, confirmed, { EGP: total }], delivery: [0, 0, {}], pickup: [0, 0, {}] }, tables: {}, offers: [], pairs: [] },
    items: items.map(([name, quantity, minor]) => [name, quantity, minor, { 12: quantity }, { id: name.toLowerCase(), money: { 12: minor } }]) };
}
const menu: SalesData["menu"] = [["latte", "Latte", "لاتيه"], ["tea", "Tea", "شاي"], ["cake", "Cake", "كيك"], ["juice", "Juice", "عصير"], ["mocha", "Mocha", "موكا"]];
const data: SalesData = { today: TODAY, hour: 12, since: dayAt(40), menu, days: [
  salesDay(40, [["Mocha", 90, 777_700]]), salesDay(6, [["Tea", 4, 20_000]]), salesDay(1, [["Cake", 3, 30_000], ["Juice", 1, 1_300]]), salesDay(0, [["Latte", 5, 35_000]]) ] };
const week = data.days.filter((day) => day.day >= dayAt(6));
const short = shortSales({ ...data, days: week } as Parameters<typeof shortSales>[0], menu);

const historyOrder = (n: number, age: number, name: string, minor: number) => ({ id: uuid(n), at: NOON - age * DAY_MS, day: dayAt(age), state: "confirmed", kind: "dine_in",
  sale: { table: "4", items: [{ n: "Latte", q: 1, p: minor }], prices: { subtotal: minor, service: 0, tax: 0, delivery: 0, total: minor, currency: "EGP" } }, who: { name } });
const historyDay = (age: number, minor: number) => ({ day: dayAt(age), orders: 1, confirmed: 1, cancelled: 0, ignored: 0, money: { EGP: minor }, unpriced: 0 });
const fullHistory = { today: TODAY, timeZone: "Africa/Cairo", keptDays: 45, since: dayAt(44), more: null, days: [historyDay(0, 35_000), historyDay(6, 20_000), historyDay(44, 777_700)],
  orders: [historyOrder(1, 0, "Today Guest", 35_000), historyOrder(2, 6, "Week Guest", 20_000), historyOrder(3, 44, "Old Guest", 777_700)] };
const shortHistory = { ...fullHistory, keptDays: 7, since: dayAt(6), days: fullHistory.days.slice(0, 2), orders: fullHistory.orders.slice(0, 2), locked: { pro: true } };

const advice = { today: TODAY, confirmed: 9, waiting: { orders: 0, money: {}, peak: null, list: [] }, together: null, slow: null, offers: [],
  stopped: [{ name: "Samir Stopped", phone: "201055500002", orders: 4, lastDay: dayAt(30), monthly: { EGP: 12_300 } }],
  once: { people: 1, money: { EGP: 4_500 }, list: [{ name: "Olfat Once", phone: "201055500003", lastDay: dayAt(20) }] } };
const noGuests = { ...advice, stopped: [], once: { people: 0, money: {}, list: [] }, locked: { guests: { requiredTier: 3 } } };
const regulars = { count: 1, customers: [{ name: "Rana Regular", phone: "201055500001", orders: 5, money: { EGP: 9_900 } }] };

const refusal = (feature: string, requiredTier: number, requiredPro = false) => ({ status: 403, body: { error: "feature_not_entitled", feature, requiredTier, ...(requiredPro ? { requiredPro } : {}) } });
const ok = (body: unknown) => ({ status: 200, body: { data: body } });
/** The Worker's answers for a plan (job 4's table). */
function answer({ tier, pro }: Plan, url: URL): { status: number; body: unknown } | null {
  const at = url.pathname;
  if (at.endsWith("/plan-usage")) return ok({ tier, pro, entitlements: getEntitlements(`T${tier}`),
    proFeatures: Object.fromEntries(proFeatures.map((feature) => [feature, planHasProFeature(`T${tier}`, pro, feature)])) });
  if (at.endsWith("/pager/history")) return tier === 1 ? refusal("cashierRing", 2) : ok(pro ? fullHistory : shortHistory);
  if (at.endsWith("/pager/sales")) return tier === 1 ? refusal("cashierRing", 2) : ok(pro ? data : short);
  if (at.endsWith("/pager/sales/advice")) return tier === 1 || !pro ? refusal("fullSales", 2, !pro) : ok(tier === 3 ? advice : noGuests);
  if (at.endsWith("/pager/sales/regulars")) return tier < 3 ? refusal("regulars", 3) : ok(pro ? regulars : { ...regulars, locked: { pro: true } });
  return null;
}

/** Order history at an address, or the reminder other screens show. */
const harness = `
  import { createRoot } from "react-dom/client";
  import { MemoryRouter, Route, Routes } from "react-router-dom";
  import OrderHistory from "@/apps/owner/screens/order-history";
  import ExportReminder from "@/apps/owner/order-history/export-reminder";
  let root;
  window.show = (hash, locale, reminder) => {
    root?.unmount();
    root = createRoot(document.getElementById("root"));
    const props = { businessId: "b", pageId: "p", locale };
    root.render(<MemoryRouter initialEntries={["/owner/businesses/b/pages/p/order-history" + hash]}><Routes>
      <Route path="/owner/businesses/:businessId/pages/:pageId/*" element={reminder ? <div data-testid="reminder"><ExportReminder pageId="p" locale={locale} /></div> : <OrderHistory {...props} />} />
    </Routes></MemoryRouter>);
  };
`;

describe("Sales and Order history by plan", () => {
  let browser: Browser, page: Page, script = "", now: Plan, reads: string[] = [], asked: string[] = [], offline = false;

  beforeAll(async () => {
    const bundle = await build({
      stdin: { contents: harness, resolveDir: process.cwd(), loader: "tsx" }, bundle: true, write: false, format: "iife", jsx: "automatic",
      alias: { "@": path.resolve(process.cwd()) }, define: { "import.meta.env.DEV": "false", "process.env.NODE_ENV": '"production"' },
      loader: { ".css": "empty" },
    });
    script = bundle.outputFiles[0]!.text;
    browser = await chromium.launch();
  });
  afterAll(async () => { await browser.close(); });
  beforeEach(async () => {
    await page?.context().close();
    page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    reads = []; asked = []; offline = false;
    await page.route("http://owner.test/**", (route) => {
      const url = new URL(route.request().url());
      if (!url.pathname.startsWith("/owner/")) return route.fulfill({ contentType: "text/html", body: `<!doctype html><div id="root"></div><script>${script.replaceAll("</script", "<\\/script")}</script>` });
      if (offline) return route.abort("internetdisconnected");
      // no batch route here, so each read goes alone and can be seen
      const reply = url.pathname === "/owner/batch" ? null : answer(now, url);
      if (reply) reads.push(url.pathname.split("/p/")[1] ?? url.pathname.split("/b/")[1]!);
      if (url.pathname.endsWith("/regulars")) asked.push(url.search);
      return route.fulfill({ status: reply?.status ?? 404, contentType: "application/json", body: JSON.stringify(reply?.body ?? { error: "not_found" }) });
    });
    // the phone's day is the café's; timers still run
    await page.clock.setFixedTime(NOON);
    await page.goto("http://owner.test/");
  });

  const show = (hash = "", locale: Locale = "en", reminder = false) =>
    page.evaluate(([at, lang, bar]) => (window as unknown as { show: (...all: unknown[]) => void }).show(at, lang, bar), [hash, locale, reminder] as const);
  const root = () => page.locator("#root");
  const lock = () => page.getByTestId("owner-feature-locked");
  const press = (name: string) => page.getByRole("button", { name, exact: true }).click();
  /** Orders this phone kept itself: 3 and 30 days old, neither in the café's answer. */
  const keepOnThisPhone = () => page.evaluate((rows) => new Promise<void>((done, fail) => {
    const open = indexedDB.open("nextap-orders", 1);
    open.onupgradeneeded = () => { open.result.createObjectStore("orders", { keyPath: "k" }).createIndex("at", "receivedAt"); };
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("orders", "readwrite");
      for (const row of rows) tx.objectStore("orders").put(row);
      tx.oncomplete = () => { open.result.close(); done(); };
    };
  }), [[11, 3, "Phone Recent"], [12, 30, "Phone Old"]].map(([n, age, name]) => ({ k: uuid(n as number), id: uuid(n as number), p: "p", table: "7", name, items: [{ n: "Tea", q: 1 }], receivedAt: NOON - (age as number) * DAY_MS })));

  describe.each(plans)("$name", (one) => {
    beforeEach(() => { now = one; });

    it.each(["en", "ar"] as const)("shows Sales in %s with what the plan has and nothing made up", async (locale) => {
      const ar = locale === "ar";
      await show("#sales", locale);
      if (one.tier === 1) {
        await expectBrowser(lock()).toContainText(ar ? "متوفر في الباقة 2 فأعلى" : "included from tier 2");
        await expectBrowser(page.getByRole("alert")).toHaveCount(0);
        await expectBrowser(root()).toContainText(ar ? "الضغط على صفحتك" : "Page presses");
        return;
      }
      const regular = page.getByRole("button", { name: ar ? /العملاء الدائمون/ : /Regular customers/ });
      if (one.tier === 2) await expectBrowser(regular).toContainText(ar ? "الباقة 3" : "Tier 3");
      else { await expectBrowser(regular).toBeVisible(); await expectBrowser(regular).not.toContainText(ar ? "الباقة" : "Tier"); }
      if (one.pro) {
        await expectBrowser(lock()).toHaveCount(0);
        await expectBrowser(page.getByRole("button", { name: ar ? "30 يومًا" : "30 days", exact: true })).toBeVisible();
        return;
      }
      // 7 days: 200 + 313 + 350, 4 confirmed orders, and the 3 items that sold most
      const all = root();
      await expectBrowser(all).toContainText(ar ? "٨٦٣" : "EGP\u00a0863");
      await expectBrowser(all).toContainText(ar ? "طلبات مؤكدة" : "4 confirmed orders");
      for (const name of ar ? ["لاتيه", "شاي", "كيك"] : ["Latte", "Tea", "Cake"]) await expectBrowser(all).toContainText(name);
      await expectBrowser(all).not.toContainText(ar ? "عصير" : "Juice");
      await expectBrowser(all).not.toContainText(ar ? "موكا" : "Mocha");
      await expectBrowser(all).not.toContainText(ar ? "٧٬٧٧٧" : "7,777");
      await expectBrowser(lock()).toHaveCount(1);
      await expectBrowser(lock()).toContainText(ar ? "متوفر مع Pro" : "Comes with Pro");
      const locked = page.locator("[data-sales-locked] li");
      await expectBrowser(locked).toHaveCount(8);
      // a locked row is a name and "Pro": nothing to press, no digit but the "30 days" of its own name
      await expectBrowser(locked.locator("button")).toHaveCount(0);
      for (const text of (await locked.allInnerTexts()).slice(1)) expect(text).not.toMatch(/[0-9٠-٩]/);
      await expectBrowser(page.getByRole("button", { name: ar ? "30 يومًا" : "30 days", exact: true })).toHaveCount(0);
      expect(reads.filter((read) => read.startsWith("pager/"))).toEqual(["pager/sales"]);
    });

    it.each(["en", "ar"] as const)("opens advice in %s", async (locale) => {
      const ar = locale === "ar";
      await show("#sales/todo", locale);
      if (one.tier === 1) return expectBrowser(lock()).toContainText(ar ? "متوفر في الباقة 2 فأعلى" : "included from tier 2");
      if (!one.pro) {
        await expectBrowser(lock()).toContainText(ar ? "متوفر مع Pro" : "Comes with Pro");
        expect(reads).not.toContain("pager/sales/advice");
        return;
      }
      const guests = page.locator("[data-advice-locked]");
      if (one.tier === 3) {
        await expectBrowser(root()).toContainText(ar ? "١٢٣" : /EGP\s?123/);
        return expectBrowser(guests).toHaveCount(0);
      }
      await expectBrowser(guests.locator("li")).toHaveCount(2);
      for (const row of await guests.locator("li").allInnerTexts()) expect(row).toContain(ar ? "الباقة 3" : "Tier 3");
      // the lists themselves, reached by their address
      for (const view of ["message", "once"]) {
        await show(`#sales/todo/${view}`, locale);
        await expectBrowser(lock()).toContainText(ar ? "متوفر في الباقة 3 فأعلى" : "included from tier 3");
        await expectBrowser(page.locator("textarea")).toHaveCount(0);
      }
    });

    it.each(["en", "ar"] as const)("opens regular customers in %s", async (locale) => {
      const ar = locale === "ar";
      await show("#sales/regulars", locale);
      if (one.tier < 3) {
        await expectBrowser(lock()).toContainText(ar ? `متوفر في الباقة ${one.tier === 1 ? 2 : 3} فأعلى` : `included from tier ${one.tier === 1 ? 2 : 3}`);
        return expectBrowser(root()).not.toContainText("Rana");
      }
      await expectBrowser(root()).toContainText("Rana Regular");
      // the same 45 days with and without Pro, until the owner chooses others
      await expectBrowser(root()).toContainText(ar ? "بنفس رقم الهاتف في آخر 45 يومًا" : "in the last 45 days");
      expect(asked).toEqual([""]);
    });

    it.each(["en", "ar"] as const)("shows Order history in %s, this phone's own orders cut the same", async (locale) => {
      const ar = locale === "ar";
      await keepOnThisPhone();
      await show("", locale);
      const download = page.locator('[data-quick-action="export-csv"]');
      if (one.tier === 1) {
        await expectBrowser(lock()).toContainText(ar ? "متوفر في الباقة 2 فأعلى" : "included from tier 2");
        await expectBrowser(root()).not.toContainText("Phone");
        await expectBrowser(root()).toContainText(ar ? "مسح نسخة هذا الهاتف" : "Clear this phone's copy");
        return expectBrowser(download).toHaveCount(0);
      }
      await press(ar ? "7 أيام" : "7 days");
      for (const name of ["Today Guest", "Week Guest", "Phone Recent"]) await expectBrowser(root()).toContainText(name);
      await expectBrowser(root()).not.toContainText("Old");
      if (one.pro) {
        await expectBrowser(download).toBeVisible();
        await press(ar ? "45 يومًا" : "45 days");
        for (const name of ["Old Guest", "Phone Old"]) await expectBrowser(root()).toContainText(name);
        return expectBrowser(lock()).toHaveCount(0);
      }
      await expectBrowser(page.getByRole("group", { name: ar ? "سجل الطلبات" : "Order history" }).getByRole("button")).toHaveCount(2);
      await expectBrowser(download).toHaveCount(0);
      await expectBrowser(lock()).toContainText(ar ? "متوفر مع Pro" : "Comes with Pro");
      // the café cannot be asked: the phone's own list is still cut to the 7 days
      offline = true;
      await show("", locale);
      await press(ar ? "7 أيام" : "7 days");
      await expectBrowser(root()).toContainText("Phone Recent");
      await expectBrowser(root()).not.toContainText("Phone Old");
      await expectBrowser(download).toHaveCount(0);
    });

    it("reminds to download only when the plan has downloads", async () => {
      await keepOnThisPhone();
      await show("", "en", true);
      if (one.pro && one.tier > 1) return expectBrowser(page.getByRole("button", { name: "Download orders" })).toBeVisible();
      await expectBrowser.poll(() => reads).toContain("plan-usage");
      await page.waitForTimeout(300);
      await expectBrowser(page.getByRole("button", { name: "Download orders" })).toHaveCount(0);
    });
  });

  it("shows the older numbers on the next open once Pro is on, and takes them away when it is off", async () => {
    now = plan("T2");
    await show();
    await expectBrowser(lock()).toBeVisible();
    now = plan("T2 Pro");
    await show();
    await press("45 days");
    await expectBrowser(root()).toContainText("Old Guest");
    await show("#sales");
    await page.getByRole("group", { name: "Days", exact: true }).getByRole("button", { name: "All" }).click();
    await expectBrowser(root()).toContainText("EGP\u00a08,640");
    now = plan("T2");
    await show("#sales");
    await expectBrowser(root()).toContainText("EGP\u00a0863");
    await expectBrowser(lock()).toBeVisible();
  });

  it("turning Pro on while Order history is open brings every kept day, not only the newest", async () => {
    now = plan("T2");
    await show();
    await expectBrowser(lock()).toBeVisible();
    now = plan("T2 Pro");
    // the list reads again when the phone's own orders change, at most every 15 seconds
    await page.evaluate(() => window.dispatchEvent(new Event("nextap-kept-orders")));
    await expectBrowser(page.getByRole("button", { name: "45 days", exact: true })).toBeVisible({ timeout: 20_000 });
    await press("45 days");
    await expectBrowser(root()).toContainText("Old Guest");
  });

  it.each(["en", "ar"] as const)("regular customers follow the days the owner chooses with Pro, and say them, in %s", async (locale) => {
    const ar = locale === "ar";
    now = plan("T3 Pro");
    await show("#sales", locale);
    const row = page.getByRole("button", { name: ar ? /العملاء الدائمون/ : /Regular customers/ }), back = page.getByRole("button", { name: ar ? "المبيعات" : "Sales", exact: true });
    await row.click();
    await expectBrowser(root()).toContainText(ar ? "في آخر 45 يومًا." : "in the last 45 days.");
    await back.click();
    await press(ar ? "7 أيام" : "7 days");
    await row.click();
    await expectBrowser(root()).toContainText(ar ? "في آخر 7 أيام." : "in the last 7 days.");
    await back.click();
    await press(ar ? "الثلاثاء" : "Tue");
    await row.click();
    await expectBrowser(root()).toContainText(ar ? "في آخر 7 أيام، أيام الثلاثاء فقط." : "in the last 7 days, Tuesdays only.");
    await expectBrowser(root()).toContainText("Rana Regular");
    // one read each time it is opened, as before
    expect(asked).toEqual(["", `?from=${dayAt(6)}`, `?from=${dayAt(6)}&weekday=2`]);
  });

  it("draws no chart and no money for a week with no confirmed order", async () => {
    now = plan("T2");
    const days = short.days.splice(0);
    const top = short.top.splice(0);
    try {
      await show("#sales");
      await expectBrowser(root()).toContainText("No confirmed orders in the last 7 days.");
      await expectBrowser(root()).not.toContainText("EGP");
      await expectBrowser(page.getByRole("group", { name: "Money by day" })).toHaveCount(0);
      await expectBrowser(page.locator("[data-sales-locked] li")).toHaveCount(8);
    } finally { short.days.push(...days); short.top.push(...top); }
  });
});

describe("the short Sales added up", () => {
  it("is the 7 days in a row, quiet ones as 0, with the orders that had no price counted", () => {
    const sum = shortSum({ today: TODAY, top: [], locked: { pro: true }, days: [
      { day: dayAt(6), confirmed: 2, money: { EGP: 500 }, unpriced: 1 }, { day: TODAY, confirmed: 1, money: { EGP: 700, USD: 30 }, unpriced: 0 } ] });
    expect(sum).toMatchObject({ orders: 3, unpriced: 1, money: { EGP: 1_200, USD: 30 } });
    expect(sum.bars.map((bar) => [bar.key, bar.money, bar.orders])).toEqual([[dayAt(6), 500, 2], ...[5, 4, 3, 2, 1].map((age) => [dayAt(age), 0, 0]), [TODAY, 730, 1]]);
  });
});
