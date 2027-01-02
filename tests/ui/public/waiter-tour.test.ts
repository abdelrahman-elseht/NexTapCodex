import { existsSync, readFileSync } from "node:fs";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { renderWaiterPage, waiterPageParts } from "../../../workers/phase1-foundation/src/profile-ui/site/waiter-page";
import type { FreeItemPage } from "../../../workers/phase1-foundation/src/domain/loyalty-guest";

// The waiter page's help tour (public/profile-assets/waiter-help.js) in Chromium, on the page the Worker renders, with its
// own content security policy. Excludes a real camera, a screen reader and the service worker.
const publicDir = new URL("../../../workers/phase1-foundation/public", import.meta.url);
const data = (language: "en" | "ar") => ({
  language, currency: "EGP", currencyCode: "EGP", media: {}, presentation: {}, liveOffers: null, waiter: 1,
  catalog: { pageId: "p", categories: [{ id: "drinks", title: { en: "Drinks", ar: "مشروبات" }, position: 0 }],
    products: [{ id: "tea", productCode: "tea", title: { en: "Tea", ar: "شاي" }, position: 0, imageAssetId: null, categoryIds: ["drinks"], priceMinor: 3000, options: [] }] },
  settings: { orderModes: [{ id: "dine_in", label: { en: "Dine in" } }], whatsapp: "", business: { name: "Cafe", area: "" } },
});
const code = (n: number, more: Record<string, unknown> = {}) => `NXO1:j${Buffer.from(JSON.stringify({
  i: `00000000-0000-4000-8000-00000000000${n}`, t: String(n), l: [["Tea", 1, []]], a: Math.floor(Date.now() / 6e4), ...more })).toString("base64url")}`;

describe("waiter page tour", () => {
  let browser: Browser, context: BrowserContext | undefined, page: Page;
  let requests: string[] = [], errors: string[] = [];
  beforeAll(async () => { browser = await chromium.launch({ headless: true }); }, 60_000);
  afterAll(async () => browser?.close());
  afterEach(async () => { await context?.close(); expect(errors).toEqual([]); });

  const open = async (language: "en" | "ar" = "en", reducedMotion: "reduce" | "no-preference" = "reduce") => {
    requests = []; errors = [];
    const parts = waiterPageParts(`<script type="application/json" id="nextap-site-data">${JSON.stringify(data(language))}</script>`)!;
    const { html, csp } = await renderWaiterPage({ businessName: "Cafe", language } as unknown as FreeItemPage, parts, { slug: "cafe" });
    context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion });
    page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (/Content Security Policy/i.test(message.text())) errors.push(message.text()); });
    await page.route("**/*", (route) => {
      const { pathname } = new URL(route.request().url());
      requests.push(pathname);
      if (pathname === "/b/cafe/waiter") return route.fulfill({ contentType: "text/html", body: html, headers: { "content-security-policy": csp } });
      const file = new URL(`${publicDir.href}${pathname}`);
      return existsSync(file) ? route.fulfill({ contentType: "text/javascript", body: readFileSync(file) }) : route.fulfill({ status: 404, body: "" });
    });
    await page.goto("https://cafe.test/b/cafe/waiter");
    await page.locator('.brand [data-w="help"]').waitFor();
  };
  const take = (text: string) => page.evaluate((value) => (globalThis as unknown as { SiteWaiterPage: { take(text: string): Promise<string> } }).SiteWaiterPage.take(value), text);
  const help = () => page.locator('.brand [data-w="help"]').click();
  const windowHelp = () => page.locator('dialog[open] [data-w="help"]').click();
  const tour = () => page.locator(".wt");
  /** Walks to the end and returns the name of each part, in the words of the bar. */
  const walk = async () => {
    const names: string[] = [];
    for (;;) {
      await page.locator(".wt-bubble").waitFor();
      names.push((await page.locator(".wt-name").textContent())!);
      const hole = (await page.locator(".wt-ring").boundingBox())!, bubble = (await page.locator(".wt-bubble").boundingBox())!;
      expect(bubble.y >= hole.y + hole.height || bubble.y + bubble.height <= hole.y, `${names.at(-1)}: the sentence covers what is lit`).toBe(true);
      const next = page.locator('[data-t="next"]'), last = (await next.textContent()) === "Done" || (await next.textContent()) === "تم";
      await next.click();
      if (last) break;
    }
    expect(await tour().count()).toBe(0);
    return names;
  };

  it("lights only what is on the page: no orders, an open order, one the cashier has, a refused code", async () => {
    await open();
    expect(requests).not.toContain("/profile-assets/waiter-help.js");
    await help();
    expect(await walk()).toEqual(["Your orders", "Change cashier number", "Scan order code", "Show me this page"]);
    await take(code(1, { o: "No sugar" }));
    await page.waitForTimeout(550);   // the tour's last press also takes a double tap
    await help();
    expect(await walk()).toEqual(["The order", "The note", "Did it arrive?", "To cashier", "Change cashier number", "Scan order code", "Show me this page"]);
    await take(code(2, { r: 1 }));
    await page.waitForTimeout(550);
    await help();
    expect(await walk()).toEqual(["The order", "With the cashier", "To cashier", "Another order", "Change cashier number", "Scan order code", "Show me this page"]);
    await page.waitForTimeout(550);
    await page.locator('[data-w="scan"]').click();
    await page.locator("[data-w-code]").fill(code(3, { a: 1 }));
    await page.locator('[data-w="typed"]').click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    await help();
    expect((await walk())[0]).toBe("Order not added");
    // one file, fetched once, on the first press
    expect(requests.filter((path) => path.endsWith("waiter-help.js"))).toHaveLength(1);
  });

  it("explains a window inside it: no camera, the code for the cashier, Remove, the cashier's number (Arabic)", async () => {
    await open("ar");
    await page.locator('[data-w="scan"]').click();
    await page.locator("dialog[open] video").waitFor({ state: "detached" });
    await windowHelp();
    expect(await walk()).toEqual(["الكاميرا لا تعمل", "الصق الكود", "إضافة الطلب", "التقط صورة للكود", "إغلاق"]);
    await page.waitForTimeout(550);
    await page.locator('dialog[open] [data-w="close"]').click();
    await take(code(1));
    await page.locator(".wp-go").click();
    await windowHelp();
    expect(await walk()).toEqual(["الفاتورة", "كود الطلب", "أرسل على واتساب", "تم", "حذف", "إغلاق"]);
    await page.waitForTimeout(550);
    await page.locator('[data-w="remove"]').click();
    await windowHelp();
    expect(await walk()).toEqual(["حذف الطلب", "الإبقاء عليه", "إغلاق"]);
    await page.waitForTimeout(550);
    await page.locator('dialog[open] [data-w="close"]').click();
    await page.locator('[data-w="cashier"]').click();
    await windowHelp();
    expect(await walk()).toEqual(["رقم واتساب الكاشير", "حفظ", "إغلاق"]);
    // looking changed nothing: the order is still there and open
    expect(await page.locator('[data-w-list="open"] [data-id]').count()).toBe(1);
  });

  it("ends when an order arrives, and the page shows it", async () => {
    await open();
    await help();
    await page.locator(".wt-bubble").waitFor();
    await take(code(1));
    await tour().waitFor({ state: "detached" });
    await expect.poll(() => page.locator(".wp-open h3").textContent()).toBe("Table 1");
    expect(await page.evaluate(() => document.documentElement.hasAttribute("data-wt"))).toBe(false);
  });

  it("works from the keyboard: Next, the step list, Escape, and the window under it stays open", async () => {
    await open();
    await take(code(1));
    await page.locator(".wp-go").click();
    await page.locator('dialog[open] [data-w="help"]').focus();
    await page.keyboard.press("Enter");
    const focused = () => page.evaluate(() => document.activeElement?.className ?? "");
    await expect.poll(focused).toContain("wt-bubble");
    expect(await page.locator(".wt-live").textContent()).toBe("Guest asks for the price? Press to see the full bill.");
    await page.locator('[data-t="next"]').focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => page.locator(".wt-live").textContent()).toContain("The cashier scans this");
    await expect.poll(focused).toContain("wt-bubble");
    await page.locator('[data-t="all"]').click();
    expect(await page.locator(".wt-steps li").count()).toBe(6);
    await page.keyboard.press("Escape");
    expect(await page.locator(".wt-steps").count()).toBe(0);
    expect(await tour().count()).toBe(1);
    await page.keyboard.press("Escape");
    expect(await tour().count()).toBe(0);
    expect(await page.locator("dialog[open] .qr").count()).toBe(1);
    expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.w)).toBe("help");
  });

  it("takes every tap on the dimmed page, and presses nothing", async () => {
    await open();
    await help();
    await page.locator(".wt-bubble").waitFor();
    const scan = (await page.locator('[data-w="scan"]').boundingBox())!;
    await page.mouse.click(scan.x + 20, scan.y + 20);
    expect(await page.locator("dialog[open]").count()).toBe(0);
    expect(await tour().count()).toBe(1);
  });

  it("opens today's written steps instead, and an order that closes the window closes them too", async () => {
    await open();
    await help();
    await page.locator('[data-t="steps"]').click();
    expect(await tour().count()).toBe(0);
    expect(await page.locator("dialog.wh[open] h1").textContent()).toBe("Help");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(550);
    await page.locator('[data-w="scan"]').click();
    await windowHelp();
    await page.locator('[data-t="steps"]').click();
    await page.locator("dialog.wh[open]").waitFor();
    await page.evaluate(() => (document.querySelector("[data-w-dialog]") as HTMLDialogElement).close());
    await page.locator("dialog.wh[open]").waitFor({ state: "detached" });
  });

  it("moves only for people who did not ask for less motion", async () => {
    const moving = () => page.locator(".wt-bubble").evaluate((el) => getComputedStyle(el).animationName);
    await open("en", "reduce");
    await help();
    expect(await moving()).toBe("none");
    await context!.close();
    await open("en", "no-preference");
    await help();
    expect(await moving()).toBe("wt-in");
  });

  it("says in the window that Help could not be fetched there", async () => {
    await open();
    await page.route("**/waiter-help.js", (route) => route.abort());
    await page.locator('[data-w="cashier"]').click();
    await windowHelp();
    await expect.poll(() => page.locator("dialog[open] [data-w-nohelp]").textContent()).toBe("Help did not open. Check the connection and try again.");
  });
});
