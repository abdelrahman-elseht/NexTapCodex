// The customer's gift PIN screens (pin-kit.js, pin-ask.js, pin-card.js, owner Dec 30), in both languages: a cashier's request
// and each way it ends, the new total on the kept order, setting and changing a PIN, a ready gift in another browser and the
// forgotten PIN. Real files in a real browser (tests/fixtures/pin-page.ts); the server's rules are its own tests'.
import { chromium, type Browser } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pinPage, token, type PinPage } from "../fixtures/pin-page";

let browser: Browser;
const open: PinPage[] = [];
beforeAll(async () => { browser = await chromium.launch({ headless: true }); });
afterAll(async () => { await browser.close(); });

const WORDS = {
  en: { title: "The café asks to use your gift", gift: "Free coffee", use: "Use my gift", no: "Not now", done: "Done. Your new total is 80.00 EGP.",
    wrong: "Wrong PIN. No PIN yet? Ask the manager.", ended: "The café took the request back. Your gift was not used.", expired: "The request timed out. You still have your gift.",
    cancelled: "This order was cancelled. Your gift was not used.", held: "Your gift is waiting on another order.", locked: /^Too many tries\. Try again at \d/, forgot: "Forgot PIN",
    sent: "If that email is saved for this card, a code is on its way. It works for 10 minutes.", badCode: "That code is wrong or too old", line: "Gift: Free coffee · New total 80.00 EGP",
    set: "Set a PIN for your gifts", change: "Change PIN or email", weak: "Too easy to guess, like 1111 or 1234. Choose another.", mismatch: "The two PINs are not the same", short: "Type 4 digits",
    manager: "Ask the manager to allow it, then save your PIN within 15 minutes.", exists: "This card already has a PIN. Change it here.", saved: "Saved. The café will ask for it before your gift is used.",
    nothing: "Type a new PIN or an email", pair: "Wrong number or PIN. No PIN yet? Ask the manager.", got: "Done. Close this, then tap \"Show my code\".", fallback: "Or tell the cashier your number" },
  ar: { title: "الكافيه عايز يستخدم هديتك", gift: "قهوة مجانية", use: "استخدم هديتي", no: "مش دلوقتي", done: "تمام. الإجمالي الجديد 80.00\u00a0ج.م.",
    wrong: "الرقم السري غلط. معندكش رقم سري؟ اسأل المدير.", ended: "الكافيه سحب الطلب. هديتك ما اتستخدمتش.", expired: "وقت الطلب خلص. هديتك لسه معاك.",
    cancelled: "الطلب ده اتلغى. هديتك ما اتستخدمتش.", held: "هديتك محجوزة على طلب تاني.", locked: /^محاولات كتير\. جرّب تاني الساعة /, forgot: "نسيت الرقم السري",
    sent: "لو الإيميل ده متسجل على الكارت، الكود في الطريق. يشتغل لمدة 10 دقايق.", badCode: "الكود غلط أو انتهى", line: "الهدية: قهوة مجانية · الإجمالي الجديد 80.00\u00a0ج.م",
    set: "اعمل رقم سري لهديتك", change: "غيّر الرقم السري أو الإيميل", weak: "سهل يتخمن، زي 1111 أو 1234. اختار رقم تاني.", mismatch: "الرقمين مش زي بعض", short: "اكتب 4 أرقام",
    manager: "اطلب من المدير يسمحلك، وبعدها احفظ الرقم السري خلال 15 دقيقة.", exists: "الكارت ده عليه رقم سري بالفعل. غيّره من هنا.", saved: "تم الحفظ. الكافيه هيطلبه قبل ما هديتك تتستخدم.",
    nothing: "اكتب رقم سري جديد أو إيميل", pair: "الرقم أو الرقم السري غلط. معندكش رقم سري؟ اسأل المدير.", got: "تمام. اقفل ودوس «اعرض الكود».", fallback: "أو قل رقمك للكاشير" },
} as const;
const currency = { en: "EGP", ar: "ج.م" } as const;
const PIN = "/api/loyalty/pin/cafe/";
const soon = () => new Date(Date.now() + 9 * 60_000).toISOString();

describe.each(["en", "ar"] as const)("gift PIN screens (%s)", (lang) => {
  const w = WORDS[lang];
  const ask = (until = soon()) => ({ en: "Free coffee", ar: "قهوة مجانية", totalMinor: 12000, withGiftMinor: 8000, currency: currency[lang], until });
  const bill = { shop: "Cafe", sums: [["Subtotal", `120.00 ${currency[lang]}`]], totalLabel: "Total", total: `120.00 ${currency[lang]}` };
  const sentOrder = { "nextap:sent:cafe": [{ id: "o1", at: Date.now(), bill, body: { items: [] } }], "nextap:last:p1": { total: bill.total }, "nextap:card:cafe": token("a") };

  const start = async (options: Partial<Parameters<typeof pinPage>[1]> = {}) => {
    const made = await pinPage(browser, { lang, storage: sentOrder, scripts: ["morph-dialog", "pin-ask"], ...options });
    open.push(made);
    return made;
  };
  const hear = (p: PinPage, reply: object) => p.page.evaluate((r) => (window as unknown as { SitePinAsk: (id: string, reply: object) => Promise<void> }).SitePinAsk("o1", r), reply);
  const stored = <T>(p: PinPage, key: string) => p.page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null") as unknown, key) as Promise<T>;
  const said = (p: PinPage, dialog = "#pin-ask") => p.page.locator(`${dialog} [role="status"]`);
  const error = (p: PinPage, dialog = "#pin-ask") => p.page.locator(`${dialog} .pin-err`);
  const asked = async (more: Partial<Parameters<typeof pinPage>[1]> = {}) => {
    const p = await start(more);
    await hear(p, { state: "waiting", giftAsk: ask() });
    await p.page.locator("#pin-ask[open]").waitFor();
    return p;
  };
  const typePin = async (p: PinPage, pin: string) => {
    await p.page.locator("#pin-ask input[name=pin]").fill(pin);
    await p.page.locator("#pin-ask [type=submit]").click();
  };

  it("opens by itself with the gift and both totals, and a PIN field no browser keeps as a password", async () => {
    const p = await asked();
    const shown = p.page.locator("#pin-ask");
    expect(await p.page.locator("#pin-ask-t").textContent()).toBe(w.title);
    const text = await shown.textContent();
    for (const part of [w.gift, `120.00`, `80.00`, w.use, w.no, w.forgot]) expect(text).toContain(part);
    const field = shown.locator("input[name=pin]");
    expect(await field.evaluate((i) => [i.getAttribute("type"), i.getAttribute("inputmode"), i.getAttribute("autocomplete"), i.closest("label")?.textContent !== ""])).toEqual(["text", "numeric", "off", true]);
    for (const control of await shown.locator("input,button").all()) expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(p.errors).toEqual([]);
  });

  it("waits for the window already open to close", async () => {
    const p = await start();
    await p.page.evaluate(() => { document.body.insertAdjacentHTML("beforeend", '<dialog id="other"></dialog>'); (document.getElementById("other") as HTMLDialogElement).showModal(); });
    await hear(p, { state: "waiting", giftAsk: ask() });
    await p.page.waitForTimeout(700);
    expect(await p.page.locator("#pin-ask[open]").count()).toBe(0);
    await p.page.evaluate(() => (document.getElementById("other") as HTMLDialogElement).close());
    await p.page.locator("#pin-ask[open]").waitFor();
  });

  it("says Wrong PIN and stays, takes Arabic digits, and says when a lock ends", async () => {
    const p = await asked();
    p.api(() => [403, { error: "wrong_pin" }]);
    await typePin(p, "٢٤٦٩");
    await expect.poll(() => error(p).textContent()).toBe(w.wrong);
    expect(p.calls[0]).toEqual({ path: `${PIN}use`, body: { orderId: "o1", pin: "2469" } });
    expect(await p.page.locator("#pin-ask input[name=pin]").inputValue()).toBe("");
    p.api(() => [429, { error: "pin_locked", lockedUntil: new Date(Date.now() + 15 * 60_000).toISOString() }]);
    await typePin(p, "2468");
    await expect.poll(() => error(p).textContent()).toMatch(w.locked);
    expect(await p.page.locator("#pin-ask[open]").count()).toBe(1);
    expect(await p.page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/2468|2469/);
  });

  it("uses the gift: says the new total, and every kept copy of the order has it", async () => {
    const p = await asked();
    p.api(() => [200, { applied: true, state: "used", gift: { en: "Free coffee", ar: "قهوة مجانية" }, totalMinor: 8000, currency: currency[lang] }]);
    await typePin(p, "2468");
    await expect.poll(() => said(p).textContent()).toBe(w.done);
    const [order] = await stored<{ giftLine: string; bill: typeof bill }[]>(p, "nextap:sent:cafe");
    expect(order!.giftLine).toBe(w.line);
    expect(order!.bill.total).toBe(`80.00 ${currency[lang]}`);
    expect(order!.bill.sums).toHaveLength(2);
    expect(order!.bill.sums[1]![0]).toContain(w.gift);
    expect(order!.bill.sums[1]![1]).toContain("40.00");
    expect(await stored(p, "nextap:last:p1")).toEqual({ total: `80.00 ${currency[lang]}` });
    expect(await p.page.evaluate(() => (window as unknown as { seen: unknown[] }).seen)).toEqual([{}]);
    // the same answer again adds no second row
    await hear(p, { state: "waiting", applied: { total: 8000, currency: currency[lang], en: "Free coffee", ar: "قهوة مجانية" } });
    expect((await stored<{ bill: typeof bill }[]>(p, "nextap:sent:cafe"))[0]!.bill.sums).toHaveLength(2);
  });

  it("says plainly what happened when the request ends elsewhere", async () => {
    const applied = { total: 8000, currency: currency[lang], en: "Free coffee", ar: "قهوة مجانية" };
    for (const [reply, words] of [[{ state: "waiting" }, w.ended], [{ state: "cancelled", by: "staff" }, w.cancelled], [{ state: "waiting", applied }, w.done]] as const) {
      const p = await asked();
      await hear(p, reply);
      await expect.poll(() => said(p).textContent()).toBe(words);
      await p.page.locator("#pin-ask [data-pin=ok]").click();
      await expect.poll(() => p.page.locator("#pin-ask[open]").count()).toBe(0);
    }
    const p = await start();
    await hear(p, { state: "waiting", giftAsk: ask(new Date(Date.now() + 2500).toISOString()) });
    await expect.poll(() => said(p).textContent(), { timeout: 5000 }).toBe(w.expired);
  });

  it("says why the gift could not go on, when the server refuses it", async () => {
    const p = await asked();
    p.api(() => [409, { error: "held" }]);
    await typePin(p, "2468");
    await expect.poll(() => said(p).textContent()).toBe(w.held);
  });

  it("declines on Not now or Escape, never on a tap beside the window, and stays closed after", async () => {
    for (const way of ["button", "escape"]) {
      const p = await asked();
      await p.page.mouse.click(4, 4);
      expect(await p.page.locator("#pin-ask[open]").count()).toBe(1);
      p.api(() => [200, { declined: true }]);
      if (way === "button") await p.page.locator("#pin-ask [data-pin=no]").click(); else await p.page.keyboard.press("Escape");
      await expect.poll(() => p.page.locator("#pin-ask[open]").count()).toBe(0);
      expect(p.calls).toEqual([{ path: `${PIN}use`, body: { orderId: "o1", decline: true } }]);
    }
  });

  it("closes without a word when another tab answered", async () => {
    const p = await asked();
    const second = ask();
    await hear(p, { state: "waiting", giftAsk: second });
    await p.page.evaluate((until) => localStorage.setItem("nextap:ask:cafe", JSON.stringify(`o1:${until}`)), second.until);
    await hear(p, { state: "waiting" });
    await expect.poll(() => p.page.locator("#pin-ask[open]").count()).toBe(0);
  });

  it("gets a new PIN by email from the request, with the same answer for any address", async () => {
    const p = await asked();
    await p.page.locator("#pin-ask [data-pin=forgot]").click();
    p.api((path) => path.endsWith("forgot") ? [200, { sent: true, resendAfterSeconds: 60, validMinutes: 10 }] : [403, { error: "reset_invalid" }]);
    await p.page.locator("#pin-ask input[name=email]").fill("guest@example.com");
    await p.page.locator("#pin-ask [type=submit]").click();
    await expect.poll(() => said(p).textContent()).toBe(w.sent);
    for (const [name, value] of [["code", "123456"], ["pin", "2580"], ["again", "2580"]] as const) await p.page.locator(`#pin-ask input[name=${name}]`).fill(value);
    await p.page.locator("#pin-ask [type=submit]").click();
    await expect.poll(() => error(p).textContent()).toBe(w.badCode);
    expect(p.calls).toEqual([{ path: `${PIN}forgot`, body: { token: token("a"), email: "guest@example.com", language: lang } }, { path: `${PIN}reset`, body: { token: token("a"), code: "123456", pin: "2580" } }]);
    await p.page.keyboard.press("Escape");
    await p.page.locator("#pin-ask [data-pin=no]").waitFor();
    expect(p.calls).toHaveLength(2);
  });

  it("is told by order-ready.js, and the card keeps the gift through a refresh", async () => {
    const made = { "nextap:made:cafe": [{ id: "o1", at: Date.now(), made: Date.now(), bill, body: { items: [], mode: "dine_in" } }] };
    const p = await start({ storage: made, scripts: ["morph-dialog"] });
    const applied = { total: 8000, currency: currency[lang], en: "Free coffee", ar: "قهوة مجانية" };
    p.api((path) => path.endsWith("/status") ? [200, { state: "confirmed", made: 1000, held: true, applied }] : undefined);
    await p.page.addScriptTag({ url: "/profile-assets/site/order-ready.js" });
    const line = p.page.locator("#cart-orders .pay-note", { hasText: "80.00" });
    await line.waitFor();
    expect(await line.textContent()).toBe(w.line);
    p.api(() => undefined);
    await p.page.reload();
    await p.page.addScriptTag({ url: "/profile-assets/site/order-ready.js" });
    await expect.poll(() => line.count()).toBe(1);
  });

  it("shows a new request in place of the last one's result, and says done when the connection told first", async () => {
    const p = await asked();
    p.api(() => [409, { error: "held" }]);
    await typePin(p, "2468");
    await expect.poll(() => said(p).textContent()).toBe(w.held);
    await hear(p, { state: "waiting", giftAsk: ask(new Date(Date.now() + 8 * 60_000).toISOString()) });
    await p.page.locator("#pin-ask input[name=pin]").waitFor();
    await hear(p, { state: "waiting", applied: { total: 8000, currency: currency[lang], en: "Free coffee", ar: "قهوة مجانية" } });
    await expect.poll(() => said(p).textContent()).toBe(w.done);
  });

  it("asks once for a ready order as the guest comes back, only on a phone with a ready gift", async () => {
    for (const [rewardsReady, calls] of [[1, 1], [0, 0]] as const) {
      const made = { "nextap:made:cafe": [{ id: "o1", at: Date.now(), made: Date.now(), ready: Date.now(), shown: 1, bill, body: { items: [], mode: "dine_in" } }], "nextap:stamps:cafe": { card: { rewardsReady } } };
      const p = await start({ storage: made, scripts: ["morph-dialog", "order-ready"] });
      p.api((path) => path.endsWith("/status") ? [200, { state: "confirmed", made: 1000, ready: 500, held: true, giftAsk: ask() }] : undefined);
      await p.page.waitForTimeout(700);
      expect(p.calls).toEqual([]);   // nothing on load
      await p.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await p.page.waitForTimeout(700);
      expect(p.calls.filter((call) => call.path.endsWith("/status"))).toHaveLength(calls);
      expect(await p.page.locator("#pin-ask[open]").count()).toBe(calls);
    }
  });

  // --- the stamps card ---
  const count = { state: "card", stamps: 2, stampsNeeded: 5, rewardsReady: 1 };
  const stamps = async (storage: Record<string, unknown>, scripts = ["morph-dialog", "pin-card"]) => {
    const p = await start({ storage, scripts, stamps: true });
    await p.page.waitForFunction(() => "SitePin" in window);
    return p;
  };
  const inCard = async (p: PinPage, values: Record<string, string>, dialog = "#pin-card") => {
    for (const [name, value] of Object.entries(values)) await p.page.locator(`${dialog} input[name=${name}]`).fill(value);
    await p.page.locator(`${dialog} [type=submit]`).click();
  };

  it("offers a PIN only to a phone that can set one", async () => {
    const offer = (p: PinPage) => p.page.locator("#cart-stamps .pin-offer");
    for (const [storage, shown] of [
      [{ "nextap:card:cafe": token("a") }, 1],
      [{ "nextap:card:cafe": token("a"), "nextap:view:cafe": token("a") }, 0],
      [{ "nextap:stamps:cafe": { card: count, code: "w1.code" } }, 1],
      [{}, 0],
    ] as const) {
      const p = await stamps(storage);
      expect(await offer(p).count(), JSON.stringify(storage)).toBe(shown);
      if (shown) expect(await offer(p).textContent()).toBe(w.set);
    }
  });

  it("sets a PIN: checks it, says the server's reason, then offers to change it", async () => {
    const p = await stamps({ "nextap:card:cafe": token("a") });
    await p.page.locator(".pin-offer").click();
    await inCard(p, { pin: "25", again: "25" });
    expect(await error(p, "#pin-card").textContent()).toBe(w.short);
    await inCard(p, { pin: "2580", again: "2581" });
    expect(await error(p, "#pin-card").textContent()).toBe(w.mismatch);
    expect(p.calls).toEqual([]);
    for (const [reply, words] of [[[422, { error: "weak_pin" }], w.weak], [[403, { error: "ask_manager" }], w.manager]] as const) {
      p.api(() => [reply[0], reply[1]]);
      await inCard(p, { pin: "2580", again: "2580" });
      await expect.poll(() => error(p, "#pin-card").textContent()).toBe(words);
    }
    p.api(() => [200, { saved: true }]);
    await inCard(p, { pin: "2580", again: "2580", email: "guest@example.com" });
    await expect.poll(() => said(p, "#pin-card").textContent()).toBe(w.saved);
    expect(p.calls.at(-1)).toEqual({ path: `${PIN}set`, body: { token: token("a"), pin: "2580", email: "guest@example.com" } });
    expect(await p.page.locator(".pin-offer").textContent()).toBe(w.change);
    expect(await p.page.evaluate(() => JSON.stringify(localStorage))).not.toContain("2580");
  });

  it("turns to the change form on a card that has a PIN, and changes it with the old one", async () => {
    const p = await stamps({ "nextap:card:cafe": token("a") });
    await p.page.locator(".pin-offer").click();
    p.api(() => [409, { error: "pin_exists" }]);
    await inCard(p, { pin: "2580", again: "2580" });
    await expect.poll(() => error(p, "#pin-card").textContent()).toBe(w.exists);
    await inCard(p, { old: "1357" });
    expect(await error(p, "#pin-card").textContent()).toBe(w.nothing);
    p.api(() => [403, { error: "wrong_pin" }]);
    await inCard(p, { old: "1357", pin: "2580", again: "2580" });
    await expect.poll(() => error(p, "#pin-card").textContent()).toBe(w.wrong);
    p.api(() => [200, { saved: true }]);
    await inCard(p, { old: "1357", pin: "2580", again: "2580" });
    await expect.poll(() => said(p, "#pin-card").textContent()).toBeTruthy();
    expect(p.calls.at(-1)).toEqual({ path: `${PIN}change`, body: { token: token("a"), pin: "1357", newPin: "2580" } });
  });

  const away = { "nextap:stamps:cafe": { card: count } };
  const gift = async (storage: Record<string, unknown>) => {
    const p = await stamps(storage, ["morph-dialog", "gift-help", "pin-card"]);
    await p.page.locator(".gift-help").click();
    await p.page.locator("#gift-help .pin-unlock").waitFor();
    return p;
  };

  it("brings a ready gift's code to this browser with the number and PIN, keeping the cashier's way under it", async () => {
    const p = await gift(away);
    expect(await p.page.locator("#gift-help").textContent()).toContain(w.fallback);
    p.api(() => [403, { error: "wrong_pin" }]);
    await inCard(p, { phone: "01012345678", pin: "1357" }, "#gift-help");
    await expect.poll(() => error(p, "#gift-help").textContent()).toBe(w.pair);
    p.api(() => [200, { ...count, token: token("b"), code: "w1.code" }]);
    await inCard(p, { phone: "٠١٠١٢٣٤٥٦٧٨", pin: "1357" }, "#gift-help");
    await expect.poll(() => said(p, "#gift-help").textContent()).toBe(w.got);
    expect(p.calls.at(-1)).toEqual({ path: `${PIN}unlock`, body: { phone: "٠١٠١٢٣٤٥٦٧٨", pin: "1357", gift: 1 } });
    // the card is painted again: the window keeps what it said
    await p.page.evaluate(() => document.querySelector("#cart-stamps section")!.insertAdjacentHTML("beforeend", "<i></i>"));
    expect(await p.page.locator("#gift-help .pin-unlock").count()).toBe(0);
    expect(await stored(p, "nextap:stamps:cafe")).toMatchObject({ t: token("b").slice(-8), card: count, code: "w1.code" });
    // a token for looking only, so it is marked and no PIN is offered by it
    expect(await p.page.evaluate(() => [localStorage.getItem("nextap:card:cafe"), localStorage.getItem("nextap:view:cafe")])).toEqual([token("b"), token("b")]);
  });

  it("keeps the same number's own token over the one unlock gives", async () => {
    const own = token("b").slice(0, 42) + "own".repeat(8).slice(0, 22);
    const p = await gift({ ...away, "nextap:card:cafe": own });
    p.api(() => [200, { ...count, token: token("b"), code: "w1.code" }]);
    await inCard(p, { phone: "01012345678", pin: "1357" }, "#gift-help");
    await expect.poll(() => said(p, "#gift-help").textContent()).toBe(w.got);
    expect(await p.page.evaluate(() => [localStorage.getItem("nextap:card:cafe"), localStorage.getItem("nextap:view:cafe")])).toEqual([own, null]);
    expect(await stored(p, "nextap:stamps:cafe")).toMatchObject({ t: own.slice(-8) });
  });

  it("sends a code for a forgotten PIN by the number, and goes back to the form", async () => {
    const p = await gift(away);
    await p.page.locator("#gift-help [data-pin=forgot]").click();
    expect(await error(p, "#gift-help").textContent()).not.toBe("");
    await p.page.locator("#gift-help input[name=phone]").fill("01012345678");
    await p.page.locator("#gift-help [data-pin=forgot]").click();
    p.api(() => [503, { error: "email_unavailable" }]);
    await inCard(p, { email: "guest@example.com" }, "#gift-help");
    await expect.poll(() => error(p, "#gift-help").textContent()).toBeTruthy();
    expect(p.calls).toEqual([{ path: `${PIN}forgot`, body: { phone: "01012345678", email: "guest@example.com", language: lang } }]);
    await p.page.locator("#gift-help [data-pin=back]").click();
    expect(await p.page.locator("#gift-help .pin-unlock input[name=phone]").count()).toBe(1);
  });
});
