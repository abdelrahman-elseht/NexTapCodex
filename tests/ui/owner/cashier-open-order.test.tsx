// The cashier's open order as staff read and copy it (apps/owner/screens/counter/orders/): what each copy button writes, the
// customer's details above a delivery's or pickup's items, one discount, one main button per tab, the gift line only with a
// gift ready, and WhatsApp offered once. The real page in a browser over a fake Worker (cashier-gift-harness.tsx).
import { readFileSync } from "node:fs";
import path from "node:path";
import { chromium, expect as expectBrowser, type Browser, type Page } from "@playwright/test";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mainButton } from "@/apps/owner/screens/counter/orders/main-button";
import { posNote } from "@/apps/owner/screens/counter/orders/copy-text";
import { giftedOrder, readGift } from "@/apps/owner/order-gift/store";
import { orderMoney, plainAmount, posDiscount } from "@/apps/owner/screens/order-money";
import type { PagerOrder } from "@/apps/owner/screens/pager-order";
import { priceLines } from "@/workers/phase1-foundation/src/domain/order-pricing";
import { buildGiftHarness, ID, PREVIEW } from "./cashier-gift-page";
import type { Mount, Reply } from "./cashier-gift-harness";

/** The app's real styles for these classes. */
async function stylesFor(classes: string): Promise<string> {
  const file = path.resolve("components/styles.css"), { compile } = await import("@tailwindcss/node");
  return (await compile(readFileSync(file, "utf8"), { base: path.dirname(file), from: file, onDependency: () => undefined })).build(classes.split(" "));
}

const MIN = 60_000;
const prices = (total: number, more: Partial<NonNullable<PagerOrder["prices"]>> = {}) => ({ subtotal: 34000, service: 0, tax: 0, delivery: 0, total, currency: "EGP", ...more });
const order = (more: Partial<PagerOrder> = {}): PagerOrder => ({ id: ID, table: "5", name: "Ahmed", items: [{ n: "Spanish latte", q: 2, o: ["Size: Medium"], p: 28000 }, { n: "V60", q: 1, p: 6000 }], note: "No sugar",
  truncated: 0, receivedAt: Date.now() - 2 * MIN, prices: prices(30600), offers: ["Discount 10%"], offerMinors: [3400], ...more });
const delivery = (more: Partial<PagerOrder> = {}) => order({ mode: "delivery", table: "", name: "Mona", phone: "01001234567", details: "12 Tahrir St", building: "Flat 5", instructions: "Call first", ...more });
const pickup = (more: Partial<PagerOrder> = {}) => order({ mode: "pickup", table: "", name: "Sara", phone: "01001234567", ...more });
const card = (ready: number, gift?: { en: string; ar: string }) => ({ stamps: 2, needed: 8, ready, taken: 0, ...(gift ? { gift } : {}) });

describe("what the copy buttons write", () => {
  it("names a table order by customer and table, and one with no name by its table", () => {
    expect(posNote(order(), "en")).toBe("Ahmed, Table 5");
    expect(posNote(order({ name: "أحمد" }), "ar")).toBe("أحمد، طاولة 5");
    expect(posNote(order({ name: "" }), "en")).toBe("Table 5");
  });

  it("ends a pickup with the phone's last 3 digits, in Western digits, and a pickup with no phone with the name", () => {
    expect(posNote(pickup({ name: "Ahmed", phone: "01000000482" }), "en")).toBe("Pickup, Ahmed 482");
    expect(posNote(pickup({ name: "سارة", phone: "٠١٠٠١٢٣٤٥٦٧" }), "ar")).toBe("استلام، سارة 567");
    expect(posNote({ ...pickup(), phone: undefined as never }, "en")).toBe("Pickup, Sara");
  });

  it("gives a delivery's name, phone and whole address", () => {
    expect(posNote(delivery(), "en")).toBe("Mona, 01001234567, 12 Tahrir St, Flat 5");
    expect(posNote({ mode: "delivery", name: "", table: "", items: [], note: "", truncated: 0, receivedAt: 0 }, "en")).toBe("Delivery");
  });
});

describe("the discount typed into a POS, before service 12% and tax 14%", () => {
  // two lattes at 100.00 and a cake at 50.00
  const lines = [{ productId: "latte", priceMinor: 10000, qty: 2 }, { productId: "cake", priceMinor: 5000, qty: 1 }];
  const tenOff = { id: "o1", on: true, kind: "order_off" as const, pct: 10 }, freeDelivery = { id: "o2", on: true, kind: "free_delivery" as const };
  const all = { servicePercent: 12, taxPercent: 14 };
  const priced = ({ deals = [], gift = [], charges = all, mode = "dine_in" }: { deals?: object[]; gift?: object[]; charges?: object; mode?: "dine_in" | "delivery" }) => {
    const source = { products: [], categories: [], deals, currency: "EGP", charges: { onsite: charges, delivery: charges } } as unknown as Parameters<typeof priceLines>[1];
    const sum = priceLines(lines, source, { mode, now: new Date(), timeZone: "UTC", language: "en", gift: gift as never });
    return order({ offers: sum.offers.map((one) => one.label), offerMinors: sum.offers.map((one) => one.minor),
      prices: { subtotal: sum.subtotalMinor, service: sum.serviceMinor, tax: sum.taxMinor, delivery: sum.deliveryFeeMinor, total: sum.totalMinor, currency: "EGP" } });
  };
  const money = (amountMinor: number, own?: number[]) => ({ name: "Money off", on: { deal: { kind: "order_off", amountMinor } }, ...(own ? { own } : {}) });
  /** The order as it was sent, with a gift staff put on it since: only the new total is known. */
  const staffGift = (more: Parameters<typeof priced>[0] = {}) => giftedOrder(priced(more), { en: "Money off", ar: "", currency: "EGP", state: "held", totalMinor: priced({ ...more, gift: [money(3000)] }).prices!.total });

  it("offers only: 10% of 250.00 is 25.00", () => {
    const one = priced({ deals: [tenOff] });
    // 225.00 + 27.00 service + 35.28 tax
    expect(one.prices!.total).toBe(28728);
    expect(posDiscount(one)).toBe(2500);
  });
  it("the guest's own gift: 30.00", () => { expect(posDiscount(priced({ gift: [money(3000)] }))).toBe(3000); });
  it("an offer and a gift: 25.00, then 30.00", () => { expect(posDiscount(priced({ deals: [tenOff], gift: [money(3000)] }))).toBe(5500); });
  it("friends' gifts: 10.00 and 20.00", () => { expect(posDiscount(priced({ gift: [money(1000, [1, 0]), money(2000, [1, 1])] }))).toBe(3000); });
  it("a gift staff put on it: not known with service or tax in the drop, 30.00 without", () => {
    // 319.20 becomes 280.90: the 38.30 between them has service and tax in it, and must never be copied
    expect(staffGift().gifted?.off).toBe(3830);
    expect(posDiscount(staffGift())).toBeNull();
    expect(posDiscount(staffGift({ charges: {} }))).toBe(3000);
  });
  it("a gift staff put on it, with what the server says it took off the items: 30.00, and with an offer 55.00", () => {
    const answer = (total: number, itemsOffMinor?: number) => readGift({ gift: { en: "Money off", ar: "", currency: "EGP", state: "used", totalMinor: total, itemsOffMinor } }).gift;
    // 250 - 30 = 220.00 + 26.40 service + 34.496 tax; with the offer 195.00 + 23.40 + 30.576
    expect(posDiscount(giftedOrder(priced({}), answer(28090, 3000)))).toBe(3000);
    expect(posDiscount(giftedOrder(priced({ deals: [tenOff] }), answer(24898, 3000)))).toBe(5500);
    // an older answer, and one no total can have lost
    expect(posDiscount(giftedOrder(priced({}), answer(28090)))).toBeNull();
    expect(posDiscount(giftedOrder(priced({}), answer(28090, 90000)))).toBeNull();
  });
  it("free delivery comes off the fee, so an order with it gives no figure, and one with another offer does", () => {
    const charges = { ...all, deliveryFeeMinor: 4000 };
    expect(posDiscount(priced({ deals: [tenOff, freeDelivery], charges, mode: "delivery" }))).toBeNull();
    expect(posDiscount(priced({ deals: [tenOff], charges, mode: "delivery" }))).toBe(2500);
    expect(posDiscount(priced({ gift: [{ name: "Delivery", on: { deal: { kind: "free_delivery" } }, own: [1, 0] }], charges, mode: "delivery" }))).toBeNull();
  });
  it("is nothing with nothing off, and not known without prices or when the amounts do not add up", () => {
    expect(posDiscount(priced({}))).toBe(0);
    expect(posDiscount({})).toBeNull();
    expect(posDiscount({ ...priced({ gift: [money(3000)] }), offers: [], offerMinors: [] })).toBeNull();
  });

  it("copies as a plain number, and shows in Western digits in Arabic", () => {
    expect([3400, 3450, 3405, 100000].map(plainAmount)).toEqual(["34", "34.50", "34.05", "1000"]);
    expect(orderMoney(3450, "EGP", "ar", true)).toContain("34.50");
  });
});

describe("the open order on the cashier's phone", () => {
  let browser: Browser, page: Page, script = "";
  beforeAll(async () => { script = await buildGiftHarness(); browser = await chromium.launch(); });
  afterAll(async () => { await browser.close(); });
  beforeEach(async () => {
    await page?.context().close();
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route("https://owner.test/**", (route) => route.fulfill({ contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><div id="root"></div><script>${script.replaceAll("</script", "<\\/script")}</script>` }));
    await page.goto("https://owner.test/");
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (text: string) => {
      const fake = window as unknown as { refuse?: boolean; copied?: string };
      if (fake.refuse) return Promise.reject(new Error("no"));
      fake.copied = text;
      return Promise.resolve();
    } } }));
  });

  const answers = (value: Record<string, Reply[]>) => page.evaluate((next) => { Object.assign((window as unknown as { answers: object }).answers, next); }, value);
  const show = (value: PagerOrder, more: Partial<Mount> = {}) => page.evaluate((next) => (window as unknown as { mount: (mount: Mount) => void }).mount(next), { screen: "orders" as const, order: value, ...more });
  const open = () => page.getByTestId("open-order");
  const copied = async (press: string, at = 0) => { await page.getByTestId(press).nth(at).click(); return page.evaluate(() => (window as unknown as { copied?: string }).copied); };
  const making = () => ({ state: "done", doneAt: Date.now() - MIN });
  const ready = () => ({ ...making(), readyAt: Date.now() - MIN });

  it("copies the heading, one item's name alone and the discount, and says so for two seconds", async () => {
    await show(order());
    expect(await copied("copy-heading")).toBe("Ahmed, Table 5");
    expect(await copied("copy-item")).toBe("Spanish latte");
    const button = page.getByTestId("copy-item").first();
    await expectBrowser(button).toHaveText("Copied");
    await expectBrowser(open().locator("[aria-live]", { hasText: "Copied" }).first()).toBeAttached();
    await expectBrowser(button).toHaveText("", { timeout: 4_000 });
    expect(await copied("copy-item", 1)).toBe("V60");
    await expectBrowser(page.getByTestId("order-discount")).toContainText(/Discount.*34\.00.*Discount 10%/);
    expect(await copied("copy-discount")).toBe("34");
    await expectBrowser(page.getByTestId("order-total")).toContainText("306.00");
  });

  it("copies what a gift staff put on the order took off before service and tax, as the order's check says it", async () => {
    // 250.00 + 30.00 + 39.20; with 30.00 off 280.90
    const gift = { en: "Money off", ar: "", currency: "EGP", state: "held", totalMinor: 28090, itemsOffMinor: 3000 };
    await answers({ check: [{ body: { order: { state: "waiting", gift } } }] });
    await show(order({ offers: [], offerMinors: [], prices: prices(31920, { subtotal: 25000, service: 3000, tax: 3920 }) }));
    await expectBrowser(page.getByTestId("order-total")).toContainText("280.90");
    expect(await copied("copy-discount")).toBe("30");
  });

  it("has no discount to copy when free delivery is among the offers, and shows each offer with its amount", async () => {
    await show(delivery({ prices: prices(30600, { delivery: 2500 }), offers: ["Discount 10%", "Free delivery"], offerMinors: [3400, 2500] }));
    await expectBrowser(open()).toContainText(/Discount 10%.*34\.00.*Free delivery.*25\.00/);
    await expectBrowser(page.getByTestId("order-total")).toContainText("306.00");
    await expectBrowser(page.getByTestId("copy-discount")).toHaveCount(0);
  });

  it("says what was copied and where to paste it, in both languages, with nothing added before a tap and never \"POS\"", async () => {
    const say = { en: 'Copied "Ahmed, Table 5". Paste it in your system.', ar: "تم نسخ «Ahmed، طاولة 5». الصقه في السيستم عندك." };
    for (const ar of [false, true]) {
      await show(order(), { ar });
      await expectBrowser(open()).not.toContainText(/your system|السيستم/);
      await expectBrowser(page.getByTestId("copy-item").first()).toHaveAccessibleName(ar ? "انسخ اسم الصنف للسيستم عندك: Spanish latte" : "Copy the item's name for your system: Spanish latte");
      await page.getByTestId("copy-heading").click();
      await expectBrowser(open().getByText(ar ? say.ar : say.en).filter({ visible: true }).first()).toBeVisible();
      await page.getByTestId("copy-discount").click();
      await expectBrowser(open().locator("[aria-live]", { hasText: ar ? "تم نسخ «34». الصقه في السيستم عندك." : 'Copied "34". Paste it in your system.' })).toBeAttached();
      expect(await open().evaluate((one) => one.outerHTML)).not.toMatch(/\bPOS\b|نقاط البيع/);
    }
    await show(pickup());
    await expectBrowser(page.getByTestId("copy-phone")).toHaveAccessibleName(/^Copy for your system: Phone\s*01001234567$/);
  });

  it("says plainly when the phone refuses to copy", async () => {
    await show(order());
    await page.evaluate(() => { (window as unknown as { refuse: boolean }).refuse = true; });
    await page.getByTestId("copy-item").first().click();
    await expectBrowser(page.getByTestId("copy-item").first()).toHaveText("Not copied. Try again.");
  });

  it("puts a delivery's details above its items, each copied by its own row", async () => {
    await show(delivery());
    const top = await page.getByTestId("contact-details").boundingBox(), item = await page.getByTestId("copy-item").first().boundingBox();
    expect(top!.y).toBeLessThan(item!.y);
    // said once, above the items
    expect((await open().innerText()).split("12 Tahrir St")).toHaveLength(2);
    for (const [row, text] of [["copy-name", "Mona"], ["copy-phone", "01001234567"], ["copy-address", "12 Tahrir St"], ["copy-building", "Flat 5"], ["copy-instructions", "Call first"]] as const) expect(await copied(row)).toBe(text);
  });

  it("does the same for a pickup in Arabic, and shows none for a table, whose number stays in Details", async () => {
    await show(pickup({ details: "8:00 PM" }), { ar: true });
    await expectBrowser(page.getByTestId("contact-details")).toContainText("رقم الهاتف");
    expect(await copied("copy-address")).toBe("8:00 PM");
    await expectBrowser(page.getByTestId("copy-address")).toContainText("تم النسخ");
    await expectBrowser(page.getByTestId("order-total")).toContainText("306.00");
    await show(order({ phone: "01001234567" }));
    await expectBrowser(open()).toContainText("Table 5 · Ahmed");
    await expectBrowser(page.getByTestId("contact-details")).toHaveCount(0);
    await expectBrowser(open()).not.toContainText("01001234567");
    await page.getByTestId("order-details").click();
    await expectBrowser(open()).toContainText("01001234567");
  });

  it("shows the gift line only with a gift ready, by its name when the order has it, and opens the gift panel", async () => {
    await answers({ "gift/preview": [{ body: { usable: false, reason: "no_gift" } }] });
    await show(order({ card: card(1, { en: "Free cookie", ar: "كوكيز مجانية" }) }));
    await expectBrowser(page.getByTestId("has-gift")).toContainText("Has a gift: Free cookie");
    await page.getByTestId("use-gift").click();
    await expectBrowser(page.getByTestId("gift-panel")).toBeVisible();
    await show(order({ card: card(1) }));
    await expectBrowser(page.getByTestId("has-gift").locator("p")).toHaveText("Has a gift");
    for (const none of [order({ card: card(0) }), order(), order({ card: card(1), gift: "used" })]) {
      await show(none);
      await expectBrowser(page.getByTestId("order-total")).toBeVisible();
      await expectBrowser(page.getByTestId("use-gift")).toHaveCount(0);
      await expectBrowser(page.getByTestId("has-gift")).toHaveCount(0);
    }
  });

  it("offers WhatsApp once: in Making the plain button, in Ready the ready message, with Call in both", async () => {
    const chats = open().locator('a[href^="https://wa.me/"]');
    await show(pickup(), { marks: making() });
    await expectBrowser(chats).toHaveText(["WhatsApp"]);
    await show(pickup(), { marks: ready() });
    await page.getByRole("tab", { name: /^Ready/ }).click();
    await expectBrowser(chats).toHaveText(['Send "your order is ready" on WhatsApp']);
    await expectBrowser(open().getByRole("link", { name: "Call" })).toBeVisible();
  });

  it("has one main button in New, Making and Ready, and none in Later", async () => {
    const main = open().locator("button.bg-primary");
    await show(order());
    await expectBrowser(main).toHaveText(["Confirm order"]);
    await show(order(), { marks: making() });
    await expectBrowser(main).toHaveText(["Ready, tell the customer"]);
    await show(order(), { marks: ready() });
    await page.getByRole("tab", { name: /^Ready/ }).click();
    await expectBrowser(main).toHaveText(["Picked up"]);
    await show(order({ due: Date.now() + 120 * MIN, start: Date.now() + 45 * MIN }), { marks: making() });
    await page.getByRole("tab", { name: /^Later/ }).click();
    await expectBrowser(page.getByTestId("start-now")).toHaveText("Start making it now");
    await expectBrowser(open()).toContainText("Starts in 45 min. We remind you when it is time.");
    await expectBrowser(main).toHaveCount(0);
  });

  /** Stamps the order from its own button, as staff do when Confirm gave no stamp; the count is kept while the page is open. */
  const stamp = async (value: PagerOrder, rewardsReady = 0) => {
    await answers({ check: [{ body: { order: { state: "confirmed" } } }], stamp: [{ status: 201, body: { eventId: "e1", card: { firstName: "Sara", stamps: 1 + 3 * rewardsReady, stampsNeeded: 3, rewardsReady }, rewardEn: "a free coffee", rewardAr: "قهوة مجانية" } }] });
    await show(value, { marks: making() });
    await open().getByRole("button", { name: "Stamp loyalty card" }).click();
    await expectBrowser(page.getByTestId("stamp-result")).toBeVisible();
  };

  it("keeps one main button for a stamped customer in Making, Ready and Later, with the count in one quiet row", async () => {
    const main = open().locator(".bg-primary"), chats = open().locator('a[href^="https://wa.me/"]'), row = page.getByTestId("stamp-result");
    await stamp(pickup({ stamp: true }), 1);
    await expectBrowser(main).toHaveText(["Ready, tell the customer"]);
    await expectBrowser(row).toContainText("Stamped: 1 of 3 · free item ready");
    await expectBrowser(row).not.toContainText("01001234567");
    await expectBrowser(row.getByRole("button", { name: "Undo stamp" })).toBeVisible();
    await expectBrowser(chats).toHaveText(["WhatsApp", "Send the count"]);
    expect(decodeURIComponent((await page.getByTestId("send-count").getAttribute("href"))!)).toContain("1");
    await expectBrowser(open()).not.toContainText("The order is confirmed");

    await show(pickup({ stamp: true }), { marks: ready() });
    await page.getByRole("tab", { name: /^Ready/ }).click();
    await expectBrowser(row).toContainText("Stamped: 1 of 3");
    await expectBrowser(main).toHaveText(["Picked up"]);
    await expectBrowser(chats).toHaveText(['Send "your order is ready" on WhatsApp']);
    await expectBrowser(row.getByRole("button", { name: "Undo stamp" })).toBeVisible();

    await show(pickup({ stamp: true, due: Date.now() + 120 * MIN, start: Date.now() + 45 * MIN }), { marks: making() });
    await page.getByRole("tab", { name: /^Later/ }).click();
    await expectBrowser(row).toBeVisible();
    await expectBrowser(main).toHaveCount(0);
  });

  it("greys the Ready button while the gift panel has its own main button, until it closes", async () => {
    await page.addStyleTag({ content: await stylesFor(mainButton + " bg-primary") });
    await answers({ "gift/preview": [{ body: PREVIEW }] });
    await show(order({ card: card(1) }), { marks: making(), manager: true });
    const button = page.getByTestId("cashier-ready"), colour = () => button.evaluate((one) => getComputedStyle(one).backgroundColor);
    const black = await colour();
    await page.getByTestId("use-gift").click();
    await expectBrowser(page.getByTestId("gift-use")).toBeVisible();
    await expect.poll(colour).not.toBe(black);
    expect(await page.getByTestId("gift-use").evaluate((one) => getComputedStyle(one).backgroundColor)).toBe(black);
    await page.getByTestId("gift-close").click();
    await expect.poll(colour).toBe(black);
  });

  it("reads a warning under an item in the screen's own direction", async () => {
    await show(order({ items: [{ n: "Flat white", q: 1, x: "unchecked" }] }), { ar: true });
    await expectBrowser(page.getByTestId("item-warning")).toHaveAttribute("dir", "rtl");
    await expectBrowser(page.getByTestId("item-warning")).toHaveText("⚠ لم يتم التحقق من السعر والاختيارات. راجع العميل.");
  });

  it("keeps the stamps and the bill in Details", async () => {
    await show(order({ card: card(0) }));
    await expectBrowser(open()).not.toContainText("Stamps 2 of 8");
    await page.getByTestId("order-details").click();
    for (const part of ["Stamps 2 of 8", "Received at", "Subtotal", "280.00"]) await expectBrowser(open()).toContainText(part);
  });
});
