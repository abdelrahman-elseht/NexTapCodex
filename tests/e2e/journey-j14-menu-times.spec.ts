// Journey J14: menu times on the guest page against the real local Worker, ending in real orders it takes. An item that ended while the
// page was open, a cart where all ended, a time chosen in an off item's window ("Choose a time"), a cart with a line that does not fit
// that time, a friend's line in a group order, and an order inside the 15 minutes after an end. The Worker's clock cannot be moved, so
// every time is set around the café's clock now: the journey is the same at any hour, also across midnight (hours that end before they
// start run into the next day). Excludes the words and states of the window (tests/unit/site-menu-times-window.test.ts) and the server's
// own rule (tests/integration and tests/unit/menu-times.test.ts).
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { createLiveCafe } from "./journey-cashier";
import { isPhoneProject, MOBILE, ownerApi, republish, uid, type Cafe } from "./journey-helpers";
import { addItem, cartBadge, fillWho, itemCard, openGuest, openItem, tab, waitReady } from "./journey-guest";

test.use({ viewport: MOBILE, serviceWorkers: "block" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); test.setTimeout(240_000); });

const DAY = 1440, ZONE = "Africa/Cairo";
const wrap = (minute: number) => ((minute % DAY) + DAY) % DAY;
function minuteNow(): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, hourCycle: "h23", hour: "2-digit", minute: "2-digit" })
    .formatToParts(new Date()).map((part) => [part.type, Number(part.value)]));
  return parts.hour! * 60 + parts.minute!;
}
type Run = [number, number];
/** Hours that start and end so many minutes from now, on the café's clock. */
const around = (from: number, to: number): Run => [wrap(minuteNow() + from), wrap(minuteNow() + to)];
const on = () => around(-120, 60), ended = () => around(-180, -60), justEnded = () => around(-120, -5), later = () => around(180, 360);

type Catalog = { revision: number; categories: Array<{ id: string }>; products: Array<{ title: { en: string }; categoryIds: string[] }> };

/** A café with three sections of two items: the first two follow their own time (null: all day), the third is always on. */
async function timedCafe(request: APIRequestContext, first: Run | null, second: Run | null) {
  const { cafe } = await createLiveCafe(request, { name: `Times Cafe ${uid()}`, menu: 6, categories: 3 });
  const owner = ownerApi(request, cafe);
  const setTimes = async (a: Run | null, b: Run | null) => {
    const { json } = await owner.get<Catalog>("/catalog");
    const runs = [a, b, null];
    const categories = json.categories.map((category, index) => ({ ...category, times: runs[index] ? [`t${index}`] : null }));
    const menuTimes = runs.flatMap((run, index) => (run ? [{ id: `t${index}`, name: { en: `Time ${index + 1}`, ar: `وقت ${index + 1}` }, hours: [run] }] : []));
    const saved = await owner.put("/catalog", { expectedRevision: json.revision, categories, products: json.products, menuTimes });
    expect(saved.status, saved.text).toBeLessThan(300);
    await republish(request, cafe);
  };
  await setTimes(first, second);
  const { json } = await owner.get<Catalog>("/catalog");
  const [a, b, c] = json.categories.map((category) => json.products.find((product) => product.categoryIds[0] === category.id)!.title.en) as [string, string, string];
  return { cafe, setTimes, a, b, c };
}

/** The page's errors and every answer the order route gave it. */
function watch(page: Page) {
  const errors: string[] = [], orders: Array<{ status: number; body: { at?: string; items: Array<{ name: string }> } }> = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    const sent = response.request();
    if (sent.method() === "POST" && new URL(response.url()).pathname.startsWith("/api/pager/")) orders.push({ status: response.status(), body: sent.postDataJSON() });
  });
  return { errors, orders };
}

const send = (page: Page) => page.locator("#cart-summary .cart-confirm");
const line = (page: Page, name: string) => page.locator("#cart-items .cart-item").filter({ hasText: name });
const lines = (page: Page) => page.locator("#cart-items .cart-item .cart-name");

async function toCart(page: Page, phone?: string) {
  await tab(page, 2).click();
  if (await page.locator("#table-number").isVisible()) await page.locator("#table-number").fill("3");
  await fillWho(page, "Mona", phone);
}
async function accepted(page: Page, orders: ReturnType<typeof watch>["orders"], count: number) {
  await send(page).click();
  await page.locator(".cf-overlay").waitFor({ timeout: 20_000 });
  await expect.poll(() => orders.length).toBe(count);
  const order = orders.at(-1)!;
  expect(order.status).toBeLessThan(300);
  return order.body;
}
const closeItem = async (page: Page) => {
  await page.locator("#sheet-close").click();
  await expect(page.locator("dialog.sheet-dialog[open]")).toHaveCount(0, { timeout: 10_000 });
};
/** A reload: a plain visit would show the copy the browser keeps of a published page for a minute. */
async function asPublishedNow(page: Page) {
  await page.reload();
  await waitReady(page);
}
/** An off item's window: it has Choose a time and no Add to cart, and its card has no +. */
async function offWindow(page: Page, name: string) {
  await openItem(page, name);
  await expect(page.locator("#add-cart")).toHaveText("Choose a time", { timeout: 15_000 });
  await expect(page.locator("#item-sheet .mt-served")).toContainText("Served");
}

test("an item that ended with the page open is greyed, taken out, and the rest is sent", async ({ page, request }) => {
  const { cafe, setTimes, a, c } = await timedCafe(request, on(), null);
  const seen = watch(page);
  await openGuest(page, cafe.slug);
  await addItem(page, a);
  await addItem(page, c);
  await setTimes(ended(), null);
  await toCart(page);
  await send(page).click();
  await expect(send(page)).toHaveText("Remove it and continue", { timeout: 15_000 });
  await expect(line(page, a)).toHaveClass(/is-out/);
  await send(page).click();
  await expect(lines(page)).toHaveText([c]);
  expect(seen.orders.map((order) => order.status)).toEqual([429]);   // the button only removed
  expect((await accepted(page, seen.orders, 2)).items.map((item) => item.name)).toEqual([c]);
  expect(seen.errors).toEqual([]);
});

test("when all ended the cart empties to the menu, where each item only offers a time", async ({ page, request }) => {
  const { cafe, setTimes, a, b } = await timedCafe(request, on(), on());
  const seen = watch(page);
  await openGuest(page, cafe.slug);
  await addItem(page, a);
  await addItem(page, b);
  await setTimes(ended(), ended());
  await toCart(page);
  await send(page).click();
  await expect(send(page)).toHaveText("Empty cart, see the menu", { timeout: 15_000 });
  await send(page).click();
  await expect.poll(() => cartBadge(page)).toBe("0");
  await asPublishedNow(page);
  await tab(page, 1).click();
  const card = await itemCard(page, a);
  await expect(card.locator("xpath=..").locator(".product-add")).toBeHidden();
  await offWindow(page, a);
  expect(seen.orders.map((order) => order.status)).toEqual([429]);
  expect(seen.errors).toEqual([]);
});

test("Choose a time books the order for a time the item is served, on a cart with a line that does not fit it", async ({ page, request }) => {
  // the first section starts in three hours; the second ends in one, so no time holds both
  const start = later();
  const { cafe, a, b, c } = await timedCafe(request, start, on());
  const seen = watch(page);
  await openGuest(page, cafe.slug);
  await addItem(page, b);
  await addItem(page, c);
  await offWindow(page, a);
  await page.locator("#add-cart").click();
  const times = page.locator("dialog.ct[open]");
  await expect(times.locator(".ct-switch")).toHaveText("This changes your order from On-site to Pickup.");
  await expect(times.locator(".ct-g")).toHaveCount(0);   // no "As soon as possible"
  await expect(times.locator(".ct-ok")).toContainText("Add for");
  await times.locator(".ct-ok").click();
  await expect(times).toHaveCount(0);
  await expect.poll(() => cartBadge(page)).toBe("3");   // every line is counted, the grey one too
  await closeItem(page);
  await toCart(page, "01155500123");
  await expect(lines(page)).toHaveCount(3);   // never taken out unasked
  await expect(line(page, b)).toHaveClass(/is-out/);
  await expect(send(page)).toHaveText("Remove it and continue");
  await send(page).click();
  await expect(lines(page)).toHaveCount(2);
  const body = await accepted(page, seen.orders, 1);
  expect(body.items.map((item) => item.name).sort()).toEqual([a, c].sort());
  const [hour, minute] = body.at!.slice(11).split(":").map(Number);
  expect(wrap(hour! * 60 + minute! - start[0]), `booked for ${body.at}`).toBeLessThan(30);   // the first half hour it is served
  expect(seen.errors).toEqual([]);
});

/** A friend's phone with one item, showing its code: the address its QR carries (read where the page draws it, as J11 does). */
async function friendCode(browser: Browser, cafe: Cafe, item: string) {
  const context = await browser.newContext({ viewport: MOBILE, hasTouch: true, isMobile: true, serviceWorkers: "block" });
  await context.addInitScript(() => {
    let kept: { mountGoldQrSwarm(canvas: unknown, options: { value: string }): unknown } | undefined;
    Object.defineProperty(window, "GoldQrSwarm", { configurable: true, get: () => kept, set: (real: NonNullable<typeof kept>) => {
      kept = { ...real, mountGoldQrSwarm: (canvas, options) => { (window as unknown as { shownCode: string }).shownCode = options.value; return real.mountGoldQrSwarm(canvas, options); } };
    } });
  });
  const page = await context.newPage();
  await openGuest(page, cafe.slug);
  await addItem(page, item);
  await tab(page, 2).click();
  await fillWho(page, "Omar");
  await page.locator(".cart-group").click();
  await page.locator('.gc [data-gc="show"]').click();
  await expect(page.locator(".gc .gc-qr canvas")).toBeVisible({ timeout: 10_000 });
  const code = await page.evaluate(() => (window as unknown as { shownCode: string }).shownCode);
  await context.close();
  return code;
}

test("a friend's item that ended is greyed under their name, and the group order goes without it", async ({ page, browser, request }) => {
  const { cafe, setTimes, a, c } = await timedCafe(request, on(), null);
  const seen = watch(page);
  const code = await friendCode(browser, cafe, a);
  await openGuest(page, cafe.slug);
  await addItem(page, c);
  await page.goto("about:blank");
  await page.goto(code);
  await expect(page.locator(".gc [role=status].gc-ok")).toBeVisible({ timeout: 30_000 });
  await page.locator('.gc [data-gc="close"]').click();
  await expect(page.locator(".gc[open]")).toHaveCount(0);
  await setTimes(ended(), null);
  await toCart(page);
  await send(page).click();
  await expect(page.locator("#cart-summary .bill-note")).toContainText("Omar", { timeout: 15_000 });
  await expect(line(page, a)).toHaveClass(/is-out/);
  await send(page).click();
  await expect(lines(page)).toHaveText([c]);
  expect((await accepted(page, seen.orders, 2)).items.map((item) => item.name)).toEqual([c]);
  expect(seen.errors).toEqual([]);
});

test("inside the 15 minutes after the end the cart's line is still sent, while the menu only offers a time", async ({ page, request }) => {
  const { cafe, setTimes, a } = await timedCafe(request, on(), null);
  const seen = watch(page);
  await openGuest(page, cafe.slug);
  await addItem(page, a);
  await setTimes(justEnded(), null);
  await asPublishedNow(page);   // the cart is kept
  await offWindow(page, a);
  await closeItem(page);
  await toCart(page);
  await expect(lines(page)).toHaveText([a]);
  await page.waitForFunction(() => "SiteCartTimes" in window);   // the lines are judged: before this none is grey
  await expect(line(page, a)).not.toHaveClass(/is-out/);
  expect((await accepted(page, seen.orders, 1)).items.map((item) => item.name)).toEqual([a]);
  expect(seen.errors).toEqual([]);
});
