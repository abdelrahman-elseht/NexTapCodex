// "Has a gift" and "Use" on the cashier's open order, the manager's parts of the customer's card, and the new total on the
// owner's order page and history (apps/owner/order-gift/). The real screens in a browser over a fake Worker
// (cashier-gift-harness.tsx). The Worker's rules are tested in tests/integration/phase1-loyalty-gift-approval.test.ts.
import { chromium, expect as expectBrowser, type Browser, type Page } from "@playwright/test";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildGiftHarness, giftOrder as order, ID, PREVIEW } from "./cashier-gift-page";
import type { Mount, Reply } from "./cashier-gift-harness";

type Fake = Window & { answers: Record<string, Reply[]>; calls: Array<{ path: string; body: unknown }>; live: { onmessage: (event: { data: string }) => void }; mount: (mount: Mount) => void; release: () => void };

describe("a customer's gift on the staff's screens", () => {
  let browser: Browser;
  let page: Page;
  let script = "";

  beforeAll(async () => {
    script = await buildGiftHarness();
    browser = await chromium.launch();
  });
  afterAll(async () => { await browser.close(); });
  beforeEach(async () => {
    await page?.context().close();
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route("https://owner.test/**", (route) => route.fulfill({ contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><div id="root"></div><script>${script.replaceAll("</script", "<\\/script")}</script>` }));
    await page.goto("https://owner.test/");
  });

  const answers = (value: Record<string, Reply[]>) => page.evaluate((next) => { Object.assign((window as unknown as Fake).answers, next); }, value);
  const mount = (value: Mount) => page.evaluate((next) => (window as unknown as Fake).mount(next), value);
  const sent = (path: string) => page.evaluate((one) => (window as unknown as Fake).calls.filter((call) => call.path === one).map((call) => call.body), path);
  const live = async (message: object) => {
    await page.waitForFunction(() => Boolean((window as unknown as Fake).live?.onmessage));
    await page.evaluate((data) => (window as unknown as Fake).live.onmessage({ data }), JSON.stringify({ type: "gift", id: ID, ...message }));
  };
  const check = (more: object = {}): Reply => ({ body: { order: { state: "waiting", ...more } } });
  const ask = (state: string, more: object = {}) => ({ en: "Free coffee", ar: "قهوة مجانية", totalMinor: 20000, withGiftMinor: 17000, currency: "EGP", until: Date.now() + 600_000, by: "Sara", state, ...more });
  const applied = (state = "held", totalMinor = 17000) => ({ en: "Free coffee", ar: "قهوة مجانية", totalMinor, currency: "EGP", state });
  const open = async (more: Partial<Mount> = {}, checked: Reply = check()) => {
    await answers({ check: [checked], "gift/preview": [{ body: PREVIEW }] });
    await mount({ screen: "orders", order: order(), ...more });
  };
  const use = () => page.getByTestId("use-gift").click();
  const confirmButton = () => page.getByTestId("confirm-order");
  const total = () => page.getByTestId("order-total");
  const panel = () => page.getByTestId("gift-panel");
  const onOrder = () => page.getByTestId("gift-on-order");

  it("shows the gift and both totals before anything is spent, with two ways for a cashier and no direct use", async () => {
    await open();
    await use();
    await expectBrowser(panel()).toContainText("Gift: Free coffee");
    await expectBrowser(panel()).toContainText(/Total now.*200\.00/);
    await expectBrowser(panel()).toContainText(/With the gift.*170\.00/);
    await expectBrowser(page.getByTestId("gift-ask")).toBeVisible();
    await expectBrowser(page.getByTestId("gift-scan")).toBeVisible();
    await expectBrowser(page.getByTestId("gift-use")).toHaveCount(0);
    expect([await sent("gift"), await sent("gift/ask")]).toEqual([[], []]);
    await expectBrowser(total()).toContainText("200.00");
  });

  it("lets a signed-in manager use it after a confirm, once however often it is pressed, and reads the new total", async () => {
    await open({ manager: true });
    await answers({ gift: [{ hold: true, body: { applied: true, state: "held", gift: { en: "Free coffee", ar: "قهوة مجانية" }, totalMinor: 17000, currency: "EGP" } }] });
    await use();
    await expectBrowser(page.getByTestId("gift-ask")).toHaveCount(0);
    await page.getByTestId("gift-use").click();
    await expectBrowser(panel()).toContainText("The customer pays");
    expect(await sent("gift")).toEqual([]);
    await page.getByTestId("gift-use-confirm").dblclick();
    await page.evaluate(() => (window as unknown as Fake).release());
    await expectBrowser(onOrder()).toContainText("Gift on this order: Free coffee");
    await expectBrowser(onOrder()).toContainText(/Total.*170\.00.*was.*200\.00/);
    await expectBrowser(total()).toContainText("170.00");
    await expectBrowser(page.getByTestId("use-gift")).toHaveCount(0);
    expect(await sent("gift")).toEqual([{ expectTotalMinor: 17000 }]);
  });

  it("asks the customer, counts down, survives closing and opening, and takes the request back", async () => {
    await open();
    await answers({ "gift/ask": [{ body: { giftAsk: ask("waiting") } }, { body: { cancelled: true } }] });
    await use();
    await page.getByTestId("gift-ask").dblclick();
    const waiting = page.getByTestId("gift-waiting");
    await expectBrowser(waiting).toContainText("Waiting for the customer to approve on their phone.");
    await expectBrowser(waiting).toContainText(/(10:00|9:5\d) left/);
    await expectBrowser(waiting).toContainText("Asked by Sara");
    expect(await sent("gift/ask")).toEqual([{ expectTotalMinor: 17000 }]);
    // closed and opened again: the card check still says it waits
    await answers({ check: [check({ giftAsk: ask("waiting") })] });
    await mount({ screen: "orders", order: order() });
    await expectBrowser(waiting).toBeVisible();
    await page.getByTestId("gift-take-back").click();
    await expectBrowser(page.getByTestId("use-gift")).toBeVisible();
    await expectBrowser(waiting).toHaveCount(0);
    expect((await sent("gift/ask")).at(-1)).toEqual({ cancel: true });
  });

  it("follows the live connection: done, declined, refused, expired, and a gift that went back", async () => {
    await open({}, check({ giftAsk: ask("waiting") }));
    await expectBrowser(page.getByTestId("gift-waiting")).toBeVisible();
    await live({ giftAsk: ask("declined") });
    await expectBrowser(page.getByTestId("gift-last")).toHaveText("The customer said no. Nothing was used.");
    await live({ giftAsk: ask("refused", { reason: "held" }) });
    await expectBrowser(page.getByTestId("gift-last")).toContainText("The gift was not used. The gift is in another order.");
    await live({ giftAsk: ask("waiting", { until: Date.now() + 1_500 }) });
    await expectBrowser(page.getByTestId("gift-waiting")).toBeVisible();
    await expectBrowser(page.getByTestId("gift-last")).toHaveText("No answer in time. Nothing was used.");
    await expectBrowser(page.getByTestId("use-gift")).toBeVisible();
    await live({ gift: applied(), giftAsk: ask("done") });
    await expectBrowser(onOrder()).toContainText("170.00");
    await expectBrowser(total()).toContainText("170.00");
    await live({ gift: applied("back", 20000), giftAsk: ask("done") });
    await expectBrowser(page.getByTestId("gift-gone")).toContainText(/went back to the customer. Total.*200\.00/);
    await expectBrowser(total()).toContainText("200.00");
  });

  it("asks the card check once when the connection is back, and keeps the new total with no connection", async () => {
    await open({}, check({ giftAsk: ask("waiting") }));
    await expectBrowser(page.getByTestId("gift-waiting")).toBeVisible();
    await answers({ check: [check({ gift: applied() })] });
    const before = (await sent("check")).length;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expectBrowser(onOrder()).toContainText("170.00");
    expect((await sent("check")).length).toBe(before + 1);
    // reloaded with no connection: what was heard is still shown
    await page.reload();
    await answers({ check: [{ lost: true }] });
    await mount({ screen: "orders", order: order() });
    await expectBrowser(onOrder()).toContainText("170.00");
  });

  it("checks a lost answer before anything is sent again, and sends the same body on the next press", async () => {
    await open({ manager: true });
    await answers({ gift: [{ lost: true }, { body: { applied: true, state: "held", already: true, gift: { en: "Free coffee", ar: "قهوة مجانية" }, totalMinor: 17000, currency: "EGP" } }] });
    await use();
    await page.getByTestId("gift-use").click();
    await page.getByTestId("gift-use-confirm").click();
    await expectBrowser(panel().getByRole("alert")).toContainText("No connection.");
    await page.getByTestId("gift-use").click();
    await page.getByTestId("gift-use-confirm").click();
    await expectBrowser(onOrder()).toContainText("170.00");
    expect(await sent("gift")).toEqual([{ expectTotalMinor: 17000 }, { expectTotalMinor: 17000 }]);
  });

  it("sends the code scanned from the customer's phone, and says when it is not theirs", async () => {
    const code = "c".repeat(44);
    await page.evaluate((value) => {
      (window as unknown as { BarcodeDetector: unknown }).BarcodeDetector = class { static getSupportedFormats() { return Promise.resolve(["qr_code"]); } detect() { return Promise.resolve([{ rawValue: value }]); } };
      const canvas = document.createElement("canvas");
      canvas.width = 640; canvas.height = 480;
      // a stream needs frames drawn after it starts
      setInterval(() => canvas.getContext("2d")!.fillRect(0, 0, 640, 480), 50);
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: () => Promise.resolve(canvas.captureStream(5)) } });
    }, code);
    await open();
    await answers({ gift: [{ status: 404, body: { ...PREVIEW, error: "card_code_invalid" } }] });
    await use();
    await page.getByTestId("gift-scan").click();
    await expectBrowser(panel().getByRole("alert")).toContainText("That code does not work for this order.");
    expect(await sent("gift")).toEqual([{ expectTotalMinor: 17000, code }]);
  });

  it("says one plain reason when it cannot be used, and keeps the card on an older server", async () => {
    await open();
    await answers({ "gift/preview": [{ body: { usable: false, reason: "no_gift", totalMinor: 20000, currency: "EGP" } }, { status: 404, body: {} }] });
    await use();
    await expectBrowser(page.getByTestId("gift-reason")).toHaveText("No gift is ready for this customer.");
    await page.getByTestId("gift-close").click();
    await use();
    await expectBrowser(panel()).toContainText("Gifts on orders are not available yet.");
    await expectBrowser(confirmButton()).toBeEnabled();
    await expectBrowser(panel()).not.toContainText(/PIN|email/);
  });

  it("is the same in Arabic, right to left", async () => {
    await open({ ar: true });
    await expectBrowser(page.getByTestId("use-gift")).toHaveText("استخدم");
    await expectBrowser(page.getByTestId("has-gift")).toContainText("لديه هدية");
    await use();
    for (const part of ["الهدية: قهوة مجانية", "الإجمالي الآن", "مع الهدية", "اطلب موافقة العميل", "امسح كود العميل"]) await expectBrowser(panel()).toContainText(part);
    await live({ giftAsk: ask("waiting") });
    await expectBrowser(page.getByTestId("gift-waiting")).toContainText("في انتظار موافقة العميل من هاتفه.");
    await expectBrowser(page.getByTestId("gift-take-back")).toHaveText("سحب الطلب");
    await live({ giftAsk: ask("declined") });
    await expectBrowser(page.getByTestId("gift-last")).toHaveText("رفض العميل. لم تُستخدم الهدية.");
    await live({ giftAsk: ask("expired") });
    await expectBrowser(page.getByTestId("gift-last")).toHaveText("انتهى الوقت دون رد. لم تُستخدم الهدية.");
    await live({ gift: applied() });
    await expectBrowser(onOrder()).toContainText("هدية على هذا الطلب: قهوة مجانية");
  });

  it("adds the gift to an order already being made, and says when it was already used", async () => {
    await open({ marks: { state: "done", doneAt: Date.now() - 1_000 } }, check({ state: "confirmed" }));
    await expectBrowser(page.getByTestId("use-gift")).toBeVisible();
    await live({ gift: applied("used") });
    await expectBrowser(onOrder()).toContainText(/Total.*170\.00.*was.*200\.00/);
    await live({ gift: applied("lost", 20000) });
    await expectBrowser(page.getByTestId("gift-gone")).toContainText(/already used.*Charge.*200\.00/);
  });

  it("says the rest in Arabic too: a manager's confirm, a refusal, a reason, no connection, an older server, a gift that went back or was used", async () => {
    await open({ ar: true, manager: true });
    await answers({ "gift/preview": [{ lost: true }, { status: 404, body: {} }, { body: { usable: false, reason: "no_card" } }, { body: PREVIEW }] });
    await use();
    await expectBrowser(panel()).toContainText("لا يوجد اتصال.");
    await panel().getByRole("button", { name: "حاول مرة أخرى" }).click();
    await expectBrowser(panel()).toContainText("استخدام الهدية في الطلبات غير متاح بعد.");
    await page.getByTestId("gift-close").click();
    await use();
    await expectBrowser(page.getByTestId("gift-reason")).toHaveText("لا توجد بطاقة أختام لهذا العميل بعد.");
    await page.getByTestId("gift-close").click();
    await use();
    await page.getByTestId("gift-use").click();
    await expectBrowser(panel()).toContainText("استخدام قهوة مجانية في هذا الطلب؟");
    await expectBrowser(page.getByTestId("gift-use-confirm")).toHaveText("استخدمها");
    await live({ giftAsk: ask("refused", { reason: "held" }) });
    await page.getByRole("button", { name: "إلغاء", exact: true }).click();
    await page.getByTestId("gift-close").click();
    await expectBrowser(page.getByTestId("gift-last")).toContainText("لم تُستخدم الهدية. الهدية في طلب آخر.");
    await live({ gift: applied("back", 20000) });
    await expectBrowser(page.getByTestId("gift-gone")).toContainText("عادت الهدية إلى العميل.");
    await live({ gift: applied("lost", 20000) });
    await expectBrowser(page.getByTestId("gift-gone")).toContainText("الهدية استُخدمت من قبل");
  });

  it("names the gift with the new total on the owner's order page and in history, live", async () => {
    await answers({ check: [check()] });
    await mount({ screen: "owner", order: order() });
    await expectBrowser(page.getByTestId("order-page")).toContainText("200.00");
    await mount({ screen: "orders", order: order() });
    await live({ gift: applied() });
    await mount({ screen: "owner", order: order() });
    await expectBrowser(onOrder()).toContainText(/Total.*170\.00/);
    await expectBrowser(page.getByTestId("order-line-bill")).toContainText("170.00");
    await expectBrowser(page.getByTestId("order-main")).toContainText("170.00");
    await mount({ screen: "history", order: order() });
    await expectBrowser(page.locator("main > ul > li").first()).toContainText("Gift: Free coffee");
    await expectBrowser(page.locator("main > ul > li").first()).toContainText("170.00");
    // cancelled, and the gift back on the card: the old total
    await mount({ screen: "orders", order: order() });
    await live({ gift: applied("back", 20000) });
    await mount({ screen: "history", order: order(), marks: { state: "cancelled" } });
    await expectBrowser(page.locator("main > ul > li").first()).toContainText("200.00");
    await expectBrowser(page.locator("main > ul > li").first()).not.toContainText("170.00");
  });

  it("takes nothing off an ignored order in history, whatever was heard of its gift before", async () => {
    await mount({ screen: "orders", order: order() });
    await live({ gift: applied() });
    // the history's copy of an ignored order comes from the server at its full total
    await mount({ screen: "history", order: order(), marks: { state: "ignored" } });
    const row = page.locator("main > ul > li").first();
    await expectBrowser(row).toContainText("200.00");
    await expectBrowser(row).not.toContainText("170.00");
    await expectBrowser(row).not.toContainText("Gift:");
  });

  it("gives a cashier no free item by the number alone, and leaves the PIN to a manager", async () => {
    const card = { last3: "678", firstName: "Mona", stamps: 8, stampsNeeded: 8, rewardsReady: 1, rewardsRedeemed: 0, nextStampAt: null, lastStampEventId: null };
    const find = async (manager: boolean, ar = false) => {
      await answers({ lookup: [{ body: { card, last3: "678" } }], "card-link": [{ status: 404 }], "pin-reset": [{ body: { cleared: true, setWithinMinutes: 15 } }] });
      await mount({ screen: "stamps", manager, ar });
      await page.locator("#guest-phone").fill("01012345678");
      await page.locator('[data-help="counter.find"]').click();
    };
    await find(false);
    await expectBrowser(page.getByTestId("gift-needs-customer")).toContainText("To give a free coffee, scan the code on the customer's phone, or ask a manager.");
    await expectBrowser(page.getByTestId("card-scan-code")).toBeVisible();
    await expectBrowser(page.getByRole("button", { name: "Give a free coffee" })).toHaveCount(0);
    await page.getByTestId("clear-pin").click();
    await expectBrowser(page.getByTestId("clear-pin-manager")).toHaveText("A manager is needed to clear a customer's PIN.");
    await page.getByTestId("card-scan-code").click();
    await expectBrowser(page.getByTestId("free-code-scanner")).toBeVisible();

    // the customer's own code lets a cashier give it
    const code = "c".repeat(44);
    await page.evaluate((value) => {
      (window as unknown as { BarcodeDetector: unknown }).BarcodeDetector = class { static getSupportedFormats() { return Promise.resolve(["qr_code"]); } detect() { return Promise.resolve([{ rawValue: value }]); } };
      const canvas = document.createElement("canvas");
      canvas.width = 640; canvas.height = 480;
      setInterval(() => canvas.getContext("2d")!.fillRect(0, 0, 640, 480), 50);
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: () => Promise.resolve(canvas.captureStream(5)) } });
    }, code);
    await find(false);
    await answers({ "lookup-token": [{ body: { card, last3: "678" } }] });
    await page.getByTestId("card-scan-code").click();
    await expectBrowser(page.getByRole("button", { name: "Give a free coffee" })).toBeVisible();
    await expectBrowser(page.getByTestId("gift-needs-customer")).toHaveCount(0);
    expect(await sent("lookup-token")).toEqual([{ token: code }]);

    await find(true);
    await expectBrowser(page.getByRole("button", { name: "Give a free coffee" })).toBeVisible();
    await expectBrowser(page.getByTestId("gift-needs-customer")).toHaveCount(0);
    await page.getByTestId("clear-pin").click();
    await expectBrowser(page.getByTestId("clear-pin-confirm")).toContainText("Any PIN they had stops working");
    expect(await sent("pin-reset")).toEqual([]);
    await page.getByTestId("clear-pin-go").click();
    await expectBrowser(page.getByText("PIN cleared. Ask the customer to set a new one within 15 minutes.")).toBeVisible();
    expect(await sent("pin-reset")).toEqual([{ phone: "01012345678" }]);

    await find(false, true);
    await expectBrowser(page.getByTestId("gift-needs-customer")).toContainText("اطلب من المدير");
    await page.getByTestId("clear-pin").click();
    await expectBrowser(page.getByTestId("clear-pin-manager")).toHaveText("مسح الرقم السري للعميل يحتاج إلى المدير.");
  });
});
