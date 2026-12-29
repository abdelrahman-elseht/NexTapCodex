// Customer-view browser checks for the bound prototype page (/local/preview/site), ported from the prototype guard smoke.mjs.
// Taps like a customer at 390x844 on the 4x slower CPU used by smoke.mjs. One test per check. A check that fails on the
// repo page today is test.fixme with the port slice that fixes it. Static rules live in scripts/check-customer-view.mjs.
import { expect, test, type Locator, type Page } from "@playwright/test";

const siteUrl = "http://127.0.0.1:8787/local/preview/site";
// site.css is written into the page; ?sheet=file loads it as a file again, for the slow-stylesheet checks
const linkedSheetUrl = `${siteUrl}?sheet=file`;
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

  async function loadHome(page: Page, url = siteUrl) {
    await page.goto(url);
    await page.waitForFunction(() => {
      const preloader = document.getElementById("preloader");
      return !preloader || getComputedStyle(preloader).visibility === "hidden";
    }, undefined, { timeout: 30_000 });
    await page.waitForTimeout(500);
  }

  // The active tab shows a raised bubble with its icon; the other tabs show their icon.
  async function tabBarState(page: Page) {
    return page.evaluate(() => {
      // The bubbles are inline SVG since 99cc9c34: drawn means a filled disc of a real size with the tab's stroked icon on it.
      const bubbleDrawn = (bubble: HTMLElement) => {
        const disc = bubble.querySelector("circle");
        const lines = [...bubble.querySelectorAll("g path")];
        if (!disc || !lines.length) return false;
        const box = disc.getBoundingClientRect(), fill = getComputedStyle(disc);
        return box.width > 40 && box.height > 40 && fill.fill !== "none" && fill.display !== "none" &&
          lines.every((line) => getComputedStyle(line).stroke !== "none" && getComputedStyle(line).display !== "none");
      };
      // The icons may be <img> (src set, no CSS background), so a loaded image counts as drawn.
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
          const ok = +style.opacity > 0.9 && bubbleDrawn(bubble) && Math.abs(bubbleBox.left + bubbleBox.width / 2 - centre) < 8 && bubbleBox.bottom > 0 && bubbleBox.top < innerHeight;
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
    // the same first item of the menu every time, from its own category (All opens with a few items of each)
    await page.locator('#chips .chip[aria-pressed="false"]', { hasText: "Coffee" }).tap({ timeout: 2_000 }).catch(() => {});
    await page.waitForTimeout(1_200);
    const photo = page.locator('#sections .product-photo').first();
    await photo.scrollIntoViewIfNeeded();
    await photo.tap();
    await page.locator("dialog.sheet-dialog[open]").waitFor({ timeout: 5_000 });
    await page.waitForTimeout(1_500);
  }

  // Taps the first unpicked single-choice option; returns its element handle so callers can check that same node.
  async function tapOption(page: Page) {
    const row = page.locator('.sheet .sel-row[role="radio"][aria-checked="false"]:not([aria-disabled="true"])').first();
    const handle = await row.elementHandle({ timeout: 5_000 });
    await row.tap();
    return handle;
  }

  // Add stays off until every required group has a choice: pick the first open one in each group that has none.
  async function pickRequired(page: Page) {
    const required = page.locator(".sheet .option-group").filter({ has: page.locator(".og-req.is-required") });
    for (const group of await required.all()) {
      if (await group.locator('.sel-row[aria-checked="true"]').count()) continue;
      await group.locator('.sel-row:not([aria-disabled="true"])').first().tap();
    }
    await expect(page.locator(".sheet .add-cart")).toBeEnabled();
  }

  // Item window, one option and the required ones, added to the cart; Add keeps the sheet open until the customer closes it.
  async function addOneToCart(page: Page) {
    await openItemWindow(page);
    await tapOption(page);
    await pickRequired(page);
    await page.waitForTimeout(1_200);
    await page.locator('.sheet .add-cart').tap();
    // Add flies the photo and adds the line while keeping the item window open.
    await expect(page.locator("dialog.sheet-dialog[open]")).toHaveCount(1, { timeout: 5_000 });
    await page.waitForTimeout(800);
    await page.locator('#sheet-close').tap();
    await expect(page.locator("dialog.sheet-dialog[open]")).toHaveCount(0, { timeout: 5_000 });
    await page.locator('.tabbar .tab[data-index="2"]').tap();
    await page.waitForTimeout(1_200);
  }

  // The film's own layers (printer, its face, the falling stamp); the finished receipt keeps none of them.
  const filmLayers = ".cf-overlay :is(.cf-shell, .cf-gap, .cf-face, .cf-deck, .cf-air)";

  // Pickup order confirmed; the receipt overlay is open and its film is over.
  async function openReceipt(page: Page) {
    await addOneToCart(page);
    await confirmPickup(page);
    await page.waitForTimeout(2_500);
    await expect(page.locator(filmLayers)).toHaveCount(0);
  }

  async function confirmPickup(page: Page) {
    await page.locator('.cart-seg[data-mode="2"]').tap();
    await page.waitForTimeout(700);
    // a pickup for tomorrow, from the window's own times, and a name before the button takes the order
    await page.locator('[data-change="when"]').tap();
    const sheet = page.locator("dialog.ct[open]");
    await sheet.locator('[data-on="1"]').tap();
    await sheet.locator('[data-day="1"]').tap();
    await sheet.locator(".ct-s .ct-c").first().tap();
    await sheet.locator("[data-ok]").tap();
    await expect(sheet).toHaveCount(0);
    await page.locator("#cart-name").tap();
    await page.locator("#cart-name").fill("A Guest");
    await expect(page.locator(".cart-confirm")).toHaveAttribute("aria-disabled", "false");
    await page.locator(".cart-confirm").scrollIntoViewIfNeeded();
    await page.locator(".cart-confirm").tap();
    await page.locator(".cf-overlay").waitFor({ timeout: 5_000 });
  }

  // 1. Slow stylesheet: the page must never show unstyled, and the tab bar must be drawn once CSS arrives.
  test("slow-css: no unstyled content shown", async ({ page }) => {
    await prepare(page, { cssDelayMs: 6_000 });
    await page.goto(linkedSheetUrl, { waitUntil: "commit" });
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
    await page.goto(linkedSheetUrl, { waitUntil: "commit" });
    await cssArrived;
    await page.waitForTimeout(800);
    await expectTabBarDrawn(page);
  });

  test("slow-css: 0 console errors, 0 failed requests", async ({ page }) => {
    const watch = await prepare(page, { cssDelayMs: 6_000 });
    await page.goto(linkedSheetUrl, { waitUntil: "commit" });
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

  test("item window: about 85% of full height, raised above centre, above the tab bar, X in the top-end corner", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await openItemWindow(page);
    const win = await page.evaluate(() => {
      // the gallery has a .sheet-dialog of its own since 302576e4: measure the window that is open
      const dialog = document.querySelector("dialog.sheet-dialog[open]")!;
      const sheet = dialog.querySelector(".sheet")!.getBoundingClientRect();
      const tabbar = document.querySelector(".tabbar")!.getBoundingClientRect();
      const close = dialog.querySelector(".sheet > .sheet-close")!.getBoundingClientRect();
      return { innerHeightPx: innerHeight, top: Math.round(sheet.top), bottom: Math.round(sheet.bottom), tabTop: Math.round(tabbar.top), xTop: Math.round(close.top - sheet.top), xRight: Math.round(sheet.right - close.right) };
    });
    // the window sits raised (owner; 5435a42c, sizes of 769aeeee): at this size 62px more room below it than above
    expect(win.bottom <= win.tabTop && win.bottom - win.top >= 500 && Math.abs(win.innerHeightPx - win.bottom - win.top - 62) <= 4 && win.xTop >= 4 && win.xTop <= 20 && win.xRight >= 4 && win.xRight <= 20, JSON.stringify(win)).toBe(true);
  });

  test("option tap: row checked in place and scribble drawn", async ({ page }) => {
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
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await openItemWindow(page);
    await tapOption(page);
    await pickRequired(page);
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

  test("cart line: photo, one-line options, and every control inside the line", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await addOneToCart(page);
    const line = await page.evaluate(() => {
      const item = document.querySelector<HTMLElement>(".cart-item");
      if (!item) return null;
      const box = item.getBoundingClientRect();
      const buttons = [...item.querySelectorAll("button:not(.cart-swipe-del)")].map((button) => button.getBoundingClientRect());
      const options = item.querySelector<HTMLElement>(".is-one-line")!;
      return {
        buttonsInside: buttons.every((button) => button.top >= box.top - 1 && button.bottom <= box.bottom + 1),
        oneLine: options.scrollHeight <= options.clientHeight + 2,
        photo: /url\(/.test(getComputedStyle(item.querySelector<HTMLElement>(".cart-photo")!).backgroundImage),
      };
    });
    expect(line).toEqual({ buttonsInside: true, oneLine: true, photo: true });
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
      return { rows: rows.length, lastRowBottom: Math.round(last), buttonsTop: actions ? Math.round(actions.getBoundingClientRect().top) : null };
    });
    expect(receipt.rows > 0 && receipt.buttonsTop !== null && receipt.lastRowBottom <= receipt.buttonsTop + 1, JSON.stringify(receipt)).toBe(true);
  });

  test("cart options, Edit and the count fit side by side in the line", async ({ page }) => {
    await prepare(page);
    await loadHome(page);
    await addOneToCart(page);
    const card = page.locator(".cart-item").first();
    await expect(card.locator(".is-one-line")).not.toBeEmpty();
    await expect(card.locator(".cart-act")).toHaveCount(1);
    const layout = await card.evaluate((row) => {
      const bounds = row.getBoundingClientRect();
      const options = row.querySelector<HTMLElement>(".is-one-line")!;
      const photo = row.querySelector(".cart-photo")!;
      const controls = [...row.querySelectorAll(".cart-qty-btn, .cart-act")];
      const inside = (element: Element) => {
        const box = element.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && box.top >= bounds.top && box.bottom <= bounds.bottom &&
          box.left >= bounds.left && box.right <= bounds.right;
      };
      return {
        photo: inside(photo) && getComputedStyle(photo).backgroundImage.startsWith("url("),
        options: inside(options) && getComputedStyle(options).whiteSpace === "nowrap" &&
          getComputedStyle(options).textOverflow === "ellipsis",
        controls: controls.every(inside) && controls.every((control) =>
          control.getBoundingClientRect().left >= options.getBoundingClientRect().right),
      };
    });
    expect(layout).toEqual({ photo: true, options: true, controls: true });
  });

  for (const language of ["en", "ar"]) {
    for (const long of [false, true]) {
      test(`receipt ${language}: ${long ? "long paper scrolls to the total" : "short paper fits and Pending takes no space"}`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 720 });
        await prepare(page);
        const url = `${siteUrl}?lang=${language}`;
        await loadHome(page, url);
        if (long) {
          // Restore a long cart using real catalog products and up to two valid option sets per product.
          await page.evaluate(() => {
            type Product = {
              id: string; name: string; price: number;
              options: { label: string; choices: { label: string }[] }[];
            };
            const catalog = Reflect.get(window, "SiteCatalogData") as { embedded(): { PRODUCTS: Product[] } };
            const { catalog: { pageId } } = JSON.parse(document.getElementById("nextap-site-data")!.textContent!);
            const lines = catalog.embedded().PRODUCTS.flatMap((product) => {
              const variants = product.options[0]?.choices.slice(0, 2).map((choice) => choice.label) ?? [""];
              return variants.map((firstChoice) => ({
                productId: product.id, name: product.name, quantity: 1, priceMinor: Math.round(product.price * 100),
                options: product.options.flatMap((group, index) => {
                  const value = index === 0 ? firstChoice : group.choices[0]?.label;
                  return value ? [{ name: group.label, value }] : [];
                }),
              }));
            });
            localStorage.setItem(`nextap:cart:${pageId}`, JSON.stringify({ updatedAt: Date.now(), lines }));
          });
          await loadHome(page, url);
          await page.locator('.tabbar .tab[data-index="2"]').tap();
        } else {
          await addOneToCart(page);
        }
        await confirmPickup(page);
        const content = page.locator(".cf-content");
        const stamp = page.locator(".cf-paper .cf-stamp-row");
        await expect(stamp).toHaveText(language === "ar" ? "قيد الانتظار" : "Pending");
        // the film (printer, paper, stamp) is over: the finished receipt keeps no layer of it. The printer's layers are there
        // from the first moment of the film, so this cannot pass before it has played
        await expect(page.locator(filmLayers)).toHaveCount(0);

        const layout = await content.evaluate((body) => {
          const actions = document.querySelector(".cf-actions")!.getBoundingClientRect();
          const total = body.parentElement!.querySelector(".cf-total")!;   // under the part that scrolls, so always in view
          const overlay = body.parentElement!.querySelector<HTMLElement>(".cf-stamp-row")!;
          const before = { height: body.scrollHeight, total: total.getBoundingClientRect().top };
          overlay.style.display = "none";
          const withoutStamp = body.scrollHeight === before.height &&
            total.getBoundingClientRect().top === before.total;
          overlay.style.display = "";
          return {
            room: actions.top - body.getBoundingClientRect().bottom,
            actionsBottom: actions.bottom,
            overflow: body.scrollHeight - body.clientHeight,
            overlay: withoutStamp && getComputedStyle(overlay).pointerEvents === "none",
          };
        });
        expect(layout.room).toBeGreaterThanOrEqual(0);
        expect(layout.actionsBottom).toBeLessThanOrEqual(720);
        expect(layout.overlay).toBe(true);
        if (long) {
          expect(layout.overflow).toBeGreaterThan(0);
          const scrolled = await content.evaluate((body) => {
            const last = body.querySelector(".cf-steps")!;
            last.scrollIntoView({ block: "nearest" });
            const bounds = body.getBoundingClientRect(), box = last.getBoundingClientRect(), total = document.querySelector(".cf-total")!.getBoundingClientRect();
            return body.scrollTop > 0 && box.bottom <= bounds.bottom + 1 && total.top >= bounds.bottom - 1 && total.bottom <= innerHeight;
          });
          expect(scrolled).toBe(true);
        } else {
          expect(layout.overflow).toBeLessThanOrEqual(1);
        }
        await page.locator("[data-cf-cancel]").tap();
      });
    }
  }

  test("Home and Catalog tabs stay drawn at their footers", async ({ page }) => {
    await prepare(page);
    await loadHome(page);
    for (const [index, name] of ["home", "catalog"].entries()) {
      const tab = page.locator(`.tabbar .tab[data-index="${index}"]`);
      if (index !== 0) await tab.tap();
      await expect(tab).toHaveAttribute("aria-current", "page");
      await page.locator(`#page-${name} footer`).scrollIntoViewIfNeeded();
      await expect.poll(async () => (await tabBarState(page)).filter((state) => state.ok)).toHaveLength(3);
    }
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

  // A guest holds + to count to 99 (1899e833): a finger stays on the button until the count reads 99. 98 single taps on the
  // wobbling button do not fit a test on the 4x slower CPU.
  async function holdTo99(page: Page, button: Locator, count: Locator) {
    await button.scrollIntoViewIfNeeded();
    const box = (await button.boundingBox())!;
    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
    await expect(count).toHaveAttribute("value", "99", { timeout: 30_000 });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await session.detach();
  }

  // Cart edit. A line is added from the first product: with its default choices (the first in each required group), or with
  // the first unpicked choice changed. thenChanged adds a second kind from the same open window, as the window offers.
  // Returns the checked choice names of the window before any change.
  async function addLine(page: Page, options: { change: boolean; extraQuantity?: number; thenChanged?: boolean }): Promise<string[]> {
    await openItemWindow(page);
    await pickRequired(page);
    const before = await checkedChoices(page);
    if (options.extraQuantity === 98) await holdTo99(page, page.locator("#qty-plus"), page.locator("#qty"));
    else for (let i = 0; i < (options.extraQuantity ?? 0); i++) await page.locator("#qty-plus").tap();
    if (options.change) await tapOption(page);
    await page.waitForTimeout(1_200);
    await page.locator(".sheet .add-cart").tap();
    // Add keeps the item window open; the customer closes it with the X.
    await expect(page.locator("dialog.sheet-dialog[open]")).toHaveCount(1, { timeout: 5_000 });
    await page.waitForTimeout(800);
    if (options.thenChanged) {
      await expect(page.locator(".sheet .add-cart")).toHaveText("Add another");
      await tapOption(page);
      await page.locator(".sheet .add-cart").tap();
      await page.waitForTimeout(800);
    }
    await page.locator("#sheet-close").tap();
    await expect(page.locator("dialog.sheet-dialog[open]")).toHaveCount(0, { timeout: 5_000 });
    await page.waitForTimeout(800);
    await page.locator('.tabbar .tab[data-index="2"]').tap();
    await page.waitForTimeout(1_200);
    return before;
  }

  async function checkedChoices(page: Page): Promise<string[]> {
    return page.locator('.sheet .sel-row[role="radio"][aria-checked="true"] .sel-name').allTextContents();
  }

  // Opens the item window from a cart line's Edit button; the window shows the line's own choices and quantity.
  async function openEdit(page: Page, index: number) {
    await page.locator(".cart-item").nth(index).locator("[data-edit]").tap();
    await page.locator("dialog.sheet-dialog[open]").waitFor({ timeout: 5_000 });
    await page.waitForTimeout(1_500);
  }

  async function saveEdit(page: Page) {
    await page.locator(".sheet .add-cart").tap();
    await expect(page.locator("dialog.sheet-dialog[open]")).toHaveCount(0, { timeout: 5_000 });
    await page.waitForTimeout(800);
  }

  // Selects each named choice that is not checked yet (the window's radio rows, matched by exact name).
  async function selectChoices(page: Page, names: string[]) {
    for (const name of names) {
      const pattern = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
      const row = page.locator('.sheet .sel-row[role="radio"]', { has: page.locator(".sel-name", { hasText: pattern }) });
      if ((await row.getAttribute("aria-checked")) === "false") await row.tap();
    }
  }

  // The cart line's description (its choices), quantity and line price, from the cart rows.
  async function cartLine(page: Page, index: number) {
    const row = page.locator(".cart-item").nth(index);
    return {
      desc: (await row.locator(".cart-desc").first().textContent())?.trim() ?? "",
      qty: Number(await row.locator(".cart-qty-num flow-number").getAttribute("value")),
      price: Number(await row.locator(".cart-price flow-number").getAttribute("value")),
    };
  }

  async function cartState(page: Page) {
    return {
      lines: await page.locator(".cart-item").count(),
      badge: Number(await page.locator("#cart-badge flow-number").getAttribute("value")),
    };
  }

  test("cart edit: round trip keeps the line and updates its choices, price and badge", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    const saved = await addLine(page, { change: false });
    const savedLine = await cartLine(page, 0);
    await openEdit(page, 0);
    expect(await checkedChoices(page), "checked rows at Edit").toEqual(saved);
    expect(await page.locator(".sheet .add-cart").textContent(), "button label").toBe("Update item");
    expect(await page.locator("#qty").getAttribute("value"), "quantity at Edit").toBe(String(savedLine.qty));
    await tapOption(page);
    await page.waitForTimeout(800);
    const changed = await checkedChoices(page);
    const newTotal = Number(await page.locator("#sheet-total").getAttribute("value"));
    await saveEdit(page);
    const after = await cartLine(page, 0);
    expect(await cartState(page), "line count and badge").toEqual({ lines: 1, badge: savedLine.qty });
    expect(changed.every((name) => after.desc.includes(name)), `desc=${after.desc}`).toBe(true);
    expect(after.price, "line price").toBe(newTotal);
  });

  test("cart edit: a line edited to equal another line merges with summed quantity", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    const defaults = await addLine(page, { change: false, thenChanged: true });
    expect((await cartState(page)).lines, "two lines before edit").toBe(2);
    await openEdit(page, 1);
    await selectChoices(page, defaults);
    await saveEdit(page);
    expect(await cartState(page), "lines and badge after merge").toEqual({ lines: 1, badge: 2 });
    expect((await cartLine(page, 0)).qty, "merged quantity").toBe(2);
  });

  test("cart edit: a merge past 99 keeps 99 and shows Max 99 per item", async ({ page }) => {
    test.slow(); // a count of 99 on a 4x-throttled CPU, like the stepper test
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    const defaults = await addLine(page, { change: false, extraQuantity: 98 });
    await addLine(page, { change: true, extraQuantity: 1 });
    await openEdit(page, 1);
    await selectChoices(page, defaults);
    await saveEdit(page);
    expect(await cartState(page), "lines and badge at the cap").toEqual({ lines: 1, badge: 99 });
    expect((await cartLine(page, 0)).qty, "capped quantity").toBe(99);
    await expect(page.locator(".cart-item [role=status]")).toHaveText("Max 99 per item");
    await expect(page.locator(".cart-item [role=status]")).toBeVisible();
  });

  test("cart edit: Cancel leaves the line unchanged", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await addLine(page, { change: false });
    const before = await cartLine(page, 0);
    await openEdit(page, 0);
    await tapOption(page);
    await page.waitForTimeout(800);
    await page.locator("dialog.sheet-dialog[open] .sheet > .sheet-close").tap();   // the gallery (302576e4) has one too
    await expect(page.locator("dialog.sheet-dialog[open]")).toHaveCount(0, { timeout: 5_000 });
    await page.waitForTimeout(800);
    expect({ line: await cartLine(page, 0), state: await cartState(page) }, "after Cancel").toEqual({ line: before, state: { lines: 1, badge: before.qty } });
  });

  test("cart edit: the edited line is restored after a reload", async ({ page }) => {
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await addLine(page, { change: false });
    await openEdit(page, 0);
    await tapOption(page);
    await page.waitForTimeout(800);
    await saveEdit(page);
    const edited = await cartLine(page, 0);
    await page.reload();
    await loadHome(page);
    await page.locator('.tabbar .tab[data-index="2"]').tap();
    await page.waitForTimeout(1_200);
    expect({ lines: await page.locator(".cart-item").count(), line: await cartLine(page, 0) }, "after reload").toEqual({ lines: 1, line: edited });
  });

  test("cart stepper stops at 99", async ({ page }) => {
    test.slow();   // a long hold and two window round trips on the 4x CPU throttle
    await prepare(page, { cpu: 4 });
    await loadHome(page);
    await addLine(page, { change: false });
    const unit = (await cartLine(page, 0)).price;
    const plus = page.locator(".cart-item [data-step=\"1\"]").first();
    const minus = page.locator(".cart-item [data-step=\"-1\"]").first();
    await holdTo99(page, plus, page.locator(".cart-item .cart-qty-num flow-number").first());
    expect((await cartLine(page, 0)).qty, "quantity at 99").toBe(99);
    await expect(plus, "+ at the cap").toHaveAttribute("aria-disabled", "true");
    // force: Playwright's tap treats aria-disabled as disabled; the + must still take the tap and show the note
    await plus.tap({ force: true });
    await plus.tap({ force: true });
    const capped = await cartLine(page, 0);
    expect({ qty: capped.qty, badge: (await cartState(page)).badge }, "quantity and badge after two more taps").toEqual({ qty: 99, badge: 99 });
    expect(capped.price, "line price at 99").toBeCloseTo(99 * unit, 2);
    expect(Number(await page.locator(".cart-sum-total flow-number").getAttribute("value")), "the total counts all 99: 470.25 less the café's three offers, with fees and taxes").toBe(353.87);
    await expect(page.locator(".cart-item [role=status]")).toHaveText("Max 99 per item");
    await expect(page.locator(".cart-item [role=status]")).toBeVisible();
    await plus.focus();
    await expect(plus, "+ stays focusable at the cap").toBeFocused();
    await minus.tap();
    expect((await cartLine(page, 0)).qty, "quantity after −").toBe(98);
    await expect(plus, "+ back to normal below 99").not.toHaveAttribute("aria-disabled", "true");
    await plus.tap();
    expect((await cartLine(page, 0)).qty, "quantity after + again").toBe(99);
  });
});
