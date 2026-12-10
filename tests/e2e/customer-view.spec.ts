// Customer-view browser checks for the bound prototype page (/local/preview/site), ported from the prototype guard smoke.mjs.
// Taps like a customer at 390x844 on the 4x slower CPU used by smoke.mjs. One test per check. A check that fails on the
// repo page today is test.fixme with the port slice that fixes it. Static rules live in scripts/check-customer-view.mjs.
import { expect, test, type Page } from "@playwright/test";

const siteUrl = "http://127.0.0.1:8787/local/preview/site";
const staffHeaders = { "x-local-test-staff": "test-admin" };
const siteCssPattern = "**/profile-assets/site/site.css";

test.describe("customer view (repo page)", () => {
  test.beforeEach(() => {
    test.skip(test.info().project.name !== "mobile-chromium", "Runs once, on the 390x844 mobile project.");
  });
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "no-preference" });

  type Watch = { errors: string[]; failed: string[] };

  async function prepare(page: Page, options: { cssDelayMs?: number; cpu?: number } = {}): Promise<Watch> {
    const watch: Watch = { errors: [], failed: [] };
    page.on("console", (message) => { if (message.type() === "error") watch.errors.push(message.text()); });
    page.on("pageerror", (error) => watch.errors.push(String(error)));
    page.on("response", (response) => { if (response.status() >= 400) watch.failed.push(`${response.status()} ${response.url()}`); });
    if (options.cssDelayMs) {
      await page.route(siteCssPattern, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, options.cssDelayMs));
        await route.continue();
      });
    }
    if (options.cpu && options.cpu > 1) {
      const session = await page.context().newCDPSession(page);
      await session.send("Emulation.setCPUThrottlingRate", { rate: options.cpu });
    }
    await page.setExtraHTTPHeaders(staffHeaders);
    return watch;
  }

  async function loadHome(page: Page) {
    await page.goto(siteUrl);
    await page.waitForFunction(() => {
      const preloader = document.getElementById("preloader");
      return !preloader || getComputedStyle(preloader).visibility === "hidden";
    }, undefined, { timeout: 30_000 });
    await page.waitForTimeout(500);
  }

  // The active tab shows a raised bubble with its icon; the other tabs show their icon.
  async function tabBarState(page: Page) {
    return page.evaluate(() => {
      // The repo markup draws bubbles and icons as <img> (src set, no CSS background), so a loaded image counts as drawn.
      const painted = (element: HTMLElement, allowChild: boolean) => {
        if (element instanceof HTMLImageElement) return element.complete && element.naturalWidth > 0;
        return /url\(/.test(getComputedStyle(element).backgroundImage) || (allowChild && Boolean(element.querySelector("svg,use,path,img")));
      };
      const tabs = [...document.querySelectorAll<HTMLElement>(".tabbar .tab")];
      const active = tabs.findIndex((tab) => tab.getAttribute("aria-current") === "page");
      return tabs.map((tab, index) => {
        const box = tab.getBoundingClientRect();
        const centre = box.left + box.width / 2;
        if (index === active) {
          const bubble = document.querySelector<HTMLElement>(`.tab-bubble[data-index="${index}"]`);
          if (!bubble) return { label: tab.getAttribute("aria-label"), active: true, ok: false };
          const bubbleBox = bubble.getBoundingClientRect();
          const style = getComputedStyle(bubble);
          const ok = +style.opacity > 0.9 && painted(bubble, false) && Math.abs(bubbleBox.left + bubbleBox.width / 2 - centre) < 8 && bubbleBox.bottom > 0 && bubbleBox.top < innerHeight;
          return { label: tab.getAttribute("aria-label"), active: true, ok };
        }
        const icon = tab.querySelector<HTMLElement>(".tab-icon");
        if (!icon) return { label: tab.getAttribute("aria-label"), active: false, ok: false };
        const style = getComputedStyle(icon);
        const ok = icon.getBoundingClientRect().width > 8 && +style.opacity > 0.9 && style.visibility !== "hidden" && painted(icon, true);
        return { label: tab.getAttribute("aria-label"), active: false, ok };
      });
    });
  }

  async function expectTabBarDrawn(page: Page) {
    const tabs = await tabBarState(page);
    expect(tabs.length === 3 && tabs.every((tab) => tab.ok), JSON.stringify(tabs)).toBe(true);
  }

  async function openItemWindow(page: Page) {
    await page.locator('.tabbar .tab[data-index="1"]').tap();
    await page.waitForTimeout(900);
    const photo = page.locator('main[aria-label$="catalog"] .product-photo').first();
    await photo.scrollIntoViewIfNeeded();
    await photo.tap();
    await page.locator("dialog.sheet-dialog[open]").waitFor({ timeout: 5_000 });
    await page.waitForTimeout(1_500);
  }

  // Taps the first unpicked single-choice option; returns its element handle so callers can check that same node.
  async function tapOption(page: Page) {
    const row = page.locator('.sheet .option[role="radio"][aria-checked="false"]:not(:disabled)').first();
    const handle = await row.elementHandle({ timeout: 5_000 });
    await row.tap();
    return handle;
  }

  // Item window, one option, added to the cart, sheet closed, cart tab open.
  async function addOneToCart(page: Page) {
    await openItemWindow(page);
    await tapOption(page);
    await page.waitForTimeout(1_200);
    await page.locator('.sheet .add-cart').tap();
    await page.waitForTimeout(1_500);
    await page.locator(".sheet > .sheet-close").tap();
    await page.waitForTimeout(1_200);
    await page.locator('.tabbar .tab[data-index="2"]').tap();
    await page.waitForTimeout(1_200);
  }

  // Pickup order confirmed; the receipt overlay is open.
  async function openReceipt(page: Page) {
    await addOneToCart(page);
    await page.locator('.cart-seg[data-mode="2"]').tap();
    await page.waitForTimeout(700);
    await page.locator(".cart-confirm").scrollIntoViewIfNeeded();
    await page.locator(".cart-confirm").tap();
    await page.locator(".cf-overlay").waitFor({ timeout: 5_000 });
    await page.waitForTimeout(2_500);
  }

  // 1. Slow stylesheet: the page must never show unstyled, and the tab bar must be drawn once CSS arrives.
  test("slow-css: no unstyled content shown", async ({ page }) => {
    await prepare(page, { cssDelayMs: 6_000 });
    await page.goto(siteUrl, { waitUntil: "commit" });
    const leaks: Array<{ t: number; visible: string[] }> = [];
    for (let t = 0; t < 7_000; t += 250) {
      const sample = await page.evaluate(() => {
        const cssOn = getComputedStyle(document.documentElement).getPropertyValue("--app-css").trim() === "visible";
        const visible = [...document.body.children].filter((element) => element.id !== "preloader" && element.getBoundingClientRect().height > 0 && getComputedStyle(element).visibility === "visible")
          .map((element) => element.tagName + (element.className ? "." + String(element.className).split(" ")[0] : ""));
        return { cssOn, visible };
      }).catch(() => null);
      if (sample && !sample.cssOn && sample.visible.length) leaks.push({ t, visible: sample.visible.slice(0, 4) });
      await page.waitForTimeout(250);
    }
    expect(leaks, JSON.stringify(leaks.slice(0, 3))).toEqual([]);
  });

  test("slow-css: tab bar drawn (active bubble + other icons)", async ({ page }) => {
    await prepare(page, { cssDelayMs: 6_000 });
    const cssArrived = page.waitForResponse((response) => response.url().endsWith("/profile-assets/site/site.css"));
    await page.goto(siteUrl, { waitUntil: "commit" });
    await cssArrived;
    await page.waitForTimeout(800);
    await expectTabBarDrawn(page);
  });

  test("slow-css: 0 console errors, 0 failed requests", async ({ page }) => {
    const watch = await prepare(page, { cssDelayMs: 6_000 });
    await page.goto(siteUrl, { waitUntil: "commit" });
    await page.waitForFunction(() => {
      const preloader = document.getElementById("preloader");
      return !preloader || getComputedStyle(preloader).visibility === "hidden";
    }, undefined, { timeout: 30_000 });
    await page.waitForTimeout(800);
    expect({ errors: watch.errors.slice(0, 3), failed: watch.failed.slice(0, 3) }).toEqual({ errors: [], failed: [] });
  });

  test("tab bar on Home: active bubble + other icons drawn", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await expectTabBarDrawn(page);
  });

  test("item window: tall, above the tab bar, X in the top-end corner", async ({ page }) => {
    test.fixme(true, "item window size and X: fails until port slice 5");
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await openItemWindow(page);
    const win = await page.evaluate(() => {
      const sheet = document.querySelector(".sheet-dialog .sheet")!.getBoundingClientRect();
      const tabbar = document.querySelector(".tabbar")!.getBoundingClientRect();
      const close = document.querySelector(".sheet > .sheet-close")!.getBoundingClientRect();
      return { top: Math.round(sheet.top), bottom: Math.round(sheet.bottom), tabTop: Math.round(tabbar.top), xTop: Math.round(close.top - sheet.top), xRight: Math.round(sheet.right - close.right) };
    });
    expect(win.bottom <= win.tabTop && win.bottom - win.top >= 600 && win.xTop >= 4 && win.xTop <= 20 && win.xRight >= 4 && win.xRight <= 20, JSON.stringify(win)).toBe(true);
  });

  test("option tap: row checked in place and scribble drawn", async ({ page }) => {
    test.fixme(true, "option scribble: fails until port slice 5");
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await openItemWindow(page);
    const handle = await tapOption(page);
    const kept = handle ? await handle.evaluate((element) => element.isConnected && element.getAttribute("aria-checked")) : null;
    await page.waitForTimeout(1_200);
    const dash = handle ? await handle.evaluate((element) => {
      const path = element.querySelector<SVGElement>(".sel-ctl svg");
      return path ? getComputedStyle(path).strokeDashoffset : "none";
    }) : "none";
    expect(kept === "true" && /^0(px)?$/.test(dash), JSON.stringify({ kept, dash })).toBe(true);
  });

  test("price: rolling digits, no gaps or overlaps", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await openItemWindow(page);
    await tapOption(page);
    await page.waitForTimeout(1_200);
    const digits = await page.evaluate(() => {
      const flow = document.querySelector<HTMLElement & { shadowRoot: ShadowRoot }>(".sheet-total-value flow-number");
      if (!flow || !flow.shadowRoot) return null;
      const parts = [...flow.shadowRoot.querySelector(".w")!.children];
      return {
        reels: flow.shadowRoot.querySelectorAll(".slot").length,
        gaps: parts.slice(1).map((part, index) => Math.round(part.getBoundingClientRect().left - parts[index]!.getBoundingClientRect().right)),
      };
    });
    expect(digits !== null && digits.reels > 0 && digits.gaps.every((gap) => Math.abs(gap) <= 1.5), JSON.stringify(digits)).toBe(true);
  });

  test("add to cart: flying photo uses the loaded window photo", async ({ page }) => {
    test.fixme(true, "flight photo: fails until port slice 5");
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await openItemWindow(page);
    await tapOption(page);
    await page.waitForTimeout(1_200);
    await page.locator('.sheet .add-cart').tap();
    const flight = await page.evaluate(() => {
      const fly = document.querySelector<HTMLElement>(".cart-fly");
      return fly ? fly.style.backgroundImage || getComputedStyle(fly).backgroundImage : null;
    });
    expect(flight !== null && /url\(/.test(flight), JSON.stringify(flight?.slice(0, 80))).toBe(true);
  });

  test("add to cart: badge shows 1", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await addOneToCart(page);
    await page.locator(".tabbar .tab[data-index=\"0\"]").tap();
    await page.waitForTimeout(1_200);
    const badge = await page.locator("#cart-badge flow-number").getAttribute("value");
    expect(badge, `badge=${badge}`).toBe("1");
  });

  test("cart card: fixed height, buttons visible, one-line options, photo set", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await addOneToCart(page);
    const card = await page.evaluate(() => {
      const item = document.querySelector<HTMLElement>(".cart-item");
      if (!item) return null;
      const box = item.getBoundingClientRect();
      const buttons = [...item.querySelectorAll("button")].map((button) => button.getBoundingClientRect());
      const desc = item.querySelector<HTMLElement>(".cart-desc");
      const photo = getComputedStyle(item.querySelector<HTMLElement>(".cart-photo")!).backgroundImage;
      return {
        h: Math.round(box.height),
        buttonsInside: buttons.every((button) => button.top >= box.top - 1 && button.bottom <= box.bottom + 1),
        oneLine: desc ? desc.scrollHeight <= desc.clientHeight + 2 : true,
        photo: /url\(/.test(photo),
      };
    });
    expect(card !== null && card.h === 101 && card.buttonsInside && card.oneLine && card.photo, JSON.stringify(card)).toBe(true);
  });

  test("tab bar on Cart: active bubble + other icons drawn", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await addOneToCart(page);
    await expectTabBarDrawn(page);
  });

  test("tab bar on Cart, scrolled to the footer: still drawn", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await addOneToCart(page);
    await page.evaluate(() => { const cart = document.getElementById("page-cart")!; cart.scrollTop = cart.scrollHeight; });
    await page.waitForTimeout(600);
    await expectTabBarDrawn(page);
  });

  test("receipt: nothing hidden behind its buttons", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await openReceipt(page);
    const receipt = await page.evaluate(() => {
      const paper = document.querySelector<HTMLElement>(".cf-overlay .cf-paper, .cf-overlay [class*=\"paper\"]");
      const actions = document.querySelector<HTMLElement>(".cf-overlay .cf-actions");
      const rows = paper ? [...paper.querySelectorAll<HTMLElement>("*")].filter((element) => element.children.length === 0 && element.textContent?.trim()) : [];
      const last = rows.length ? Math.max(...rows.map((element) => element.getBoundingClientRect().bottom)) : 0;
      return { lastRowBottom: Math.round(last), buttonsTop: actions ? Math.round(actions.getBoundingClientRect().top) : null };
    });
    expect(receipt.buttonsTop !== null && receipt.lastRowBottom <= receipt.buttonsTop + 1, JSON.stringify(receipt)).toBe(true);
  });

  test("receipt Cancel: closes and keeps the cart", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await openReceipt(page);
    const itemsBefore = await page.locator(".cart-item").count();
    await page.locator(".cf-overlay [data-cf-cancel]").tap();
    await page.waitForTimeout(800);
    const after = { overlay: await page.locator(".cf-overlay").count(), items: await page.locator(".cart-item").count(), url: page.url() };
    expect(after.overlay === 0 && after.items === itemsBefore && after.url === siteUrl, JSON.stringify({ itemsBefore, ...after })).toBe(true);
  });

  test("flow: 0 console errors, 0 failed requests", async ({ page }) => {
    const watch = await prepare(page, { cpu: 4 });
    await loadHome(page);
    await openReceipt(page);
    await page.locator(".cf-overlay [data-cf-cancel]").tap();
    await page.waitForTimeout(800);
    expect({ errors: watch.errors.slice(0, 3), failed: watch.failed.slice(0, 3) }).toEqual({ errors: [], failed: [] });
  });
});
