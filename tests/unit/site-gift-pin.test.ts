// The customer's gift PIN screens (pin-kit.js, pin-ask.js, pin-card.js, owner Dec 30), in both languages: a cashier's request
// and each way it ends, the new total on the kept order, setting and changing a PIN, a ready gift in another browser and the
// forgotten PIN. Real files in a real browser (tests/fixtures/pin-page.ts); the server's rules are its own tests'.
import { chromium, type Browser } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { GuestCard } from "../../workers/phase1-foundation/src/domain/loyalty-guest";
import { asking, locked, pinPage, refused, status, token, used, type PinPage } from "../fixtures/pin-page";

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
    changed: "Saved.", fail: "That did not work. Try again.", nothing: "Type a new PIN or an email", pair: "Wrong number or PIN. No PIN yet? Ask the manager.", got: "Done. Close this, then tap \"Show my code\".", fallback: "Or tell the cashier your number", cleared: "PIN cleared by the manager? Set a new one" },
  ar: { title: "المقهى يطلب استخدام هديتك", gift: "قهوة مجانية", use: "استخدم هديتي", no: "ليس الآن", done: "تم. الإجمالي الجديد 80.00\u00a0ج.م.",
    wrong: "الرقم السري غير صحيح. ليس لديك رقم سري؟ اسأل المدير.", ended: "سحب المقهى الطلب. لم تُستخدم هديتك.", expired: "انتهى وقت الطلب. هديتك ما زالت معك.",
    cancelled: "تم إلغاء الطلب. لم تُستخدم هديتك.", held: "هديتك محجوزة على طلب آخر.", locked: /^محاولات كثيرة\. حاول مرة أخرى الساعة /, forgot: "نسيت الرقم السري",
    sent: "إذا كان هذا البريد مسجلًا على البطاقة، فالكود في الطريق. صالح 10 دقائق.", badCode: "الكود غير صحيح أو انتهى", line: "الهدية: قهوة مجانية · الإجمالي الجديد 80.00\u00a0ج.م",
    set: "أنشئ رقمًا سريًا لهداياك", change: "غيّر الرقم السري أو البريد", weak: "سهل التخمين، مثل 1111 أو 1234. اختر غيره.", mismatch: "الرقمان غير متطابقين", short: "اكتب 4 أرقام",
    manager: "اطلب من المدير السماح لك، ثم احفظ الرقم السري خلال 15 دقيقة.", exists: "لهذه البطاقة رقم سري بالفعل. غيّره من هنا.", saved: "تم الحفظ. سيطلبه المقهى قبل استخدام هديتك.",
    changed: "تم الحفظ.", fail: "لم ينجح ذلك. حاول مرة أخرى.", nothing: "اكتب رقمًا سريًا جديدًا أو بريدًا إلكترونيًا", pair: "رقم الهاتف أو الرقم السري غير صحيح. ليس لديك رقم سري؟ اسأل المدير.", got: "تم. أغلق النافذة واضغط «اعرض الكود».", fallback: "أو قل رقمك للكاشير", cleared: "مسح المدير رقمك السري؟ أنشئ رقمًا جديدًا" },
} as const;
const currency = { en: "EGP", ar: "ج.م" } as const;
const PIN = "/api/loyalty/pin/cafe/";

describe.each(["en", "ar"] as const)("gift PIN screens (%s)", (lang) => {
  const w = WORDS[lang];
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
  const asked = async (more: Partial<Parameters<typeof pinPage>[1]> = {}, ask = asking()) => {
    const p = await start(more);
    await hear(p, await status({ ask }));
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
    await hear(p, await status({ ask: asking() }));
    await p.page.waitForTimeout(700);
    expect(await p.page.locator("#pin-ask[open]").count()).toBe(0);
    await p.page.evaluate(() => (document.getElementById("other") as HTMLDialogElement).close());
    await p.page.locator("#pin-ask[open]").waitFor();
  });

  it("says Wrong PIN and stays, takes Arabic digits, and says when a lock ends", async () => {
    const p = await asked();
    p.api(() => [403, refused("wrong_pin")]);
    await typePin(p, "٢٤٦٩");
    await expect.poll(() => error(p).textContent()).toBe(w.wrong);
    expect(p.calls[0]).toEqual({ path: `${PIN}use`, body: { orderId: "o1", pin: "2469" } });
    expect(await p.page.locator("#pin-ask input[name=pin]").inputValue()).toBe("");
    const lock = await locked(15);
    p.api(() => lock);
    await typePin(p, "2468");
    await expect.poll(() => error(p).textContent()).toMatch(w.locked);
    expect(await p.page.locator("#pin-ask[open]").count()).toBe(1);
    expect(await p.page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/2468|2469/);
  });

  it("uses the gift: says the new total, and every kept copy of the order has it", async () => {
    const p = await asked();
    p.api(() => [200, used("used")]);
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
    await hear(p, await status({ gift: "on" }));
    expect((await stored<{ bill: typeof bill }[]>(p, "nextap:sent:cafe"))[0]!.bill.sums).toHaveLength(2);
  });

  it("says plainly what happened when the request ends elsewhere", async () => {
    for (const [row, words] of [[{}, w.ended], [{ cancelled: "staff" }, w.cancelled], [{ gift: "on" }, w.done]] as const) {
      const p = await asked();
      await hear(p, await status(row));
      await expect.poll(() => said(p).textContent()).toBe(words);
      await p.page.locator("#pin-ask [data-pin=ok]").click();
      await expect.poll(() => p.page.locator("#pin-ask[open]").count()).toBe(0);
    }
  });

  it("says the request timed out, not that the café took it back, however its end is heard", async () => {
    const alone = await asked({}, asking(2500));
    await expect.poll(() => said(alone).textContent(), { timeout: 5000 }).toBe(w.expired);
    // shown late, behind another window: its time is over already
    const late = await asked({}, asking(-1000));
    await hear(late, await status());
    await expect.poll(() => said(late).textContent()).toBe(w.expired);
    for (const [left, words] of [[-1000, w.expired], [60_000, w.ended]] as const) {
      const p = await asked({}, asking(left));
      p.api(() => [409, refused("no_ask")]);
      await typePin(p, "2468");
      await expect.poll(() => said(p).textContent()).toBe(words);
    }
  });

  it("keeps the request open through an answer that says nothing about it, and stays on a server fault", async () => {
    const p = await asked();
    for (const reply of [{}, { error: "rate_limited", retryAfterSeconds: 60 }, { error: "not_found" }]) await hear(p, reply);
    expect(await said(p).count()).toBe(0);
    // the server puts the request back to waiting when applying the gift throws
    p.api(() => [500, refused("internal_error")]);
    await typePin(p, "2468");
    await expect.poll(() => error(p).textContent()).toBe(w.fail);
    expect(await p.page.locator("#pin-ask input[name=pin]").count()).toBe(1);
  });

  it("says why the gift could not go on, when the server refuses it", async () => {
    const p = await asked();
    p.api(() => [409, refused("held")]);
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
    const second = await status({ ask: asking() });
    await hear(p, second);
    await p.page.evaluate((until) => localStorage.setItem("nextap:ask:cafe", JSON.stringify(`o1:${until}`)), second.giftAsk!.until);
    await hear(p, await status());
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
    const on = await status({ done: true, gift: "on", ago: 1000 });
    p.api((path) => path.endsWith("/status") ? [200, on] : undefined);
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
    p.api(() => [409, refused("held")]);
    await typePin(p, "2468");
    await expect.poll(() => said(p).textContent()).toBe(w.held);
    await hear(p, await status({ ask: asking(8 * 60_000) }));
    await p.page.locator("#pin-ask input[name=pin]").waitFor();
    await hear(p, await status({ gift: "on" }));
    await expect.poll(() => said(p).textContent()).toBe(w.done);
  });

  const kept = (more: object) => ({ "nextap:made:cafe": [{ id: "o1", at: Date.now(), made: Date.now(), bill, body: { items: [], mode: "dine_in" }, ...more }] });
  const checks = (p: PinPage) => p.calls.filter((call) => call.path.endsWith("/status")).length;
  const later = (p: PinPage, type: string) => p.page.evaluate((name) => { (name === "pageshow" ? window : document).dispatchEvent(name === "pageshow" ? new PageTransitionEvent(name, { persisted: false }) : new Event(name)); }, type);

  it("asks once as the page loads, and once as the guest comes back, for a ready order on a phone with a ready gift", async () => {
    const answer = await status({ done: true, ready: true, ago: 500, ask: asking() });
    const load = async (order: object, rewardsReady: number) => {
      const p = await start({ storage: { ...kept(order), "nextap:stamps:cafe": { card: { rewardsReady } } }, scripts: ["morph-dialog"] });
      p.api((path) => path.endsWith("/status") ? [200, answer] : undefined);
      await p.page.addScriptTag({ url: "/profile-assets/site/order-ready.js" });
      await p.page.waitForTimeout(700);
      return p;
    };
    const p = await load({ ready: Date.now(), shown: 1 }, 1);
    expect(checks(p)).toBe(1);
    await p.page.locator("#pin-ask[open]").waitFor();
    await later(p, "pageshow");   // the load's own event, come late
    await p.page.waitForTimeout(700);
    expect(checks(p)).toBe(1);   // and no polling
    await later(p, "visibilitychange");
    await expect.poll(() => checks(p)).toBe(2);
    for (const [order, rewardsReady] of [[{ ready: Date.now(), shown: 1 }, 0], [{}, 1], [{ off: 1 }, 1], [{ got: Date.now() }, 1]] as const) expect(checks(await load(order, rewardsReady)), JSON.stringify(order)).toBe(0);
  });

  // --- a gift that came off again ---
  const id = "00000000-0000-4000-8000-000000000001";
  const gifted = async (where: "sent" | "made") => {
    // sent long enough ago that the page asks about it at once
    const order = { id, at: Date.now() - 20_000, ...(where === "made" ? { made: Date.now() - 20_000 } : {}), bill, body: { items: [], mode: "delivery" } };
    const p = await start({ storage: { [`nextap:${where}:cafe`]: [order], "nextap:last:p1": { total: bill.total } }, scripts: ["morph-dialog"] });
    const on = await status({ gift: "on", ...(where === "made" ? { done: true } : {}) });
    p.api((path) => path.endsWith("/status") ? [200, on] : undefined);
    await load(p, where);
    await p.page.locator("#cart-orders .pay-note", { hasText: "80.00" }).waitFor();
    return p;
  };
  const load = async (p: PinPage, where: "sent" | "made") => {
    for (const name of where === "sent" ? ["order-ready", "sent-order"] : ["order-ready"]) await p.page.addScriptTag({ url: `/profile-assets/site/${name}.js` });
    if (where === "sent") await p.page.evaluate(() => (window as unknown as { SiteSentOrder: () => void }).SiteSentOrder());
  };
  const tell = (p: PinPage, reply: object) => p.page.evaluate(([order, r]) => (window as unknown as { SiteOrderReady: { news: (i: string, a: unknown) => void } }).SiteOrderReady.news(order as string, r), [id, reply] as const);
  const record = async (p: PinPage) => [...await stored<object[] | null>(p, "nextap:sent:cafe") ?? [], ...await stored<object[] | null>(p, "nextap:made:cafe") ?? []][0] as { giftLine?: string; bill: typeof bill } | undefined;
  const lineCount = (p: PinPage) => p.page.locator("#cart-orders .pay-note", { hasText: w.gift }).count();
  // a receipt on screen, as receipt.js lays its sums
  const receipt = (p: PinPage, total: string) => p.page.evaluate(([order, sum]) => {
    document.body.insertAdjacentHTML("beforeend", `<div id="${order}"><dl class="cf-sums"><div><dt>Subtotal</dt><dd>${sum}</dd></div></dl><p class="cf-total"><strong>${sum}</strong></p></div>`);
  }, [id, total] as const);
  const paper = (p: PinPage) => p.page.evaluate((order) => [[...document.querySelectorAll(`[id="${order}"] .cf-sums > div`)].length, document.querySelector(`[id="${order}"] .cf-total strong`)!.textContent], id);

  it("keeps the gift through answers that are partial, older or about something else", async () => {
    const p = await gifted("made");
    for (const reply of [{}, { error: "rate_limited" }, await status(), await status({ done: true }), { state: "waiting" }]) await tell(p, reply);
    await p.page.waitForTimeout(300);
    expect(await lineCount(p)).toBe(1);
    expect((await record(p))!.bill.total).toBe(`80.00 ${currency[lang]}`);
  });

  it("takes a lost or returned gift off the bill, the card, the receipt and Order again, after a refresh too", async () => {
    for (const [where, row] of [["made", { done: true, gift: "lost" }], ["made", { cancelled: "staff", gift: "back" }], ["sent", { done: true, gift: "lost" }]] as const) {
      const p = await gifted(where);
      // after the refresh the page's own checks hear an answer with no gift in it, which changes nothing
      const plain = await status(where === "made" ? { done: true } : {});
      p.api(() => [200, plain]);
      await p.page.reload();
      await load(p, where);
      await receipt(p, `80.00 ${currency[lang]}`);
      await tell(p, await status(row));
      await expect.poll(() => lineCount(p), { message: `${where} ${JSON.stringify(row)}` }).toBe(0);
      expect(await record(p)).toMatchObject({ bill: { total: bill.total, sums: bill.sums } });
      expect(await record(p)).not.toHaveProperty("giftLine");
      expect(await stored(p, "nextap:last:p1")).toEqual({ total: bill.total });
      expect(await paper(p)).toEqual([1, bill.total]);
      // an older answer that still has it does not put it back
      await tell(p, await status({ done: true, gift: "on" }));
      await p.page.waitForTimeout(200);
      expect(await lineCount(p)).toBe(0);
    }
  });

  it("takes the gift row off a receipt drawn from the kept bill", async () => {
    const p = await gifted("made");
    const row = (await record(p))!.bill.sums[1]!;
    await receipt(p, `80.00 ${currency[lang]}`);
    await p.page.evaluate(([order, label]) => document.querySelector(`[id="${order}"] .cf-sums`)!.insertAdjacentHTML("beforeend", `<div><dt>${label}</dt><dd>-</dd></div>`), [id, row[0]!] as const);
    await tell(p, await status({ done: true, gift: "back" }));
    await expect.poll(() => paper(p)).toEqual([1, bill.total]);
  });

  it("drops the gift as an order is refused or cancelled, though the card has left the phone", async () => {
    for (const way of ["ignored", "cancel"] as const) {
      const p = await gifted("sent");
      const answer = await status(way === "ignored" ? { ignored: true } : { gift: "on" });
      p.api((path) => path.endsWith("/cancel") ? [200, { state: "cancelled" }] : [200, answer]);
      if (way === "ignored") { await p.page.reload(); await load(p, "sent"); }
      else for (let tap = 0; tap < 2; tap += 1) await p.page.locator("#cart-orders [data-sent=drop]").click();
      await expect.poll(() => stored(p, "nextap:last:p1"), { message: way, timeout: 12_000 }).toEqual({ total: bill.total });
      // without order-card.js the plain card says "Order cancelled" for a moment before it goes
      await expect.poll(() => lineCount(p), { message: way, timeout: 6000 }).toBe(0);
    }
  });

  // --- the stamps card ---
  const count: GuestCard = { state: "card", stamps: 2, stampsNeeded: 5, rewardsReady: 1, rewardEn: "Free coffee", rewardAr: "قهوة مجانية" };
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
    // said as the window's own line at the top, not as a mistake
    await expect.poll(() => said(p, "#pin-card").textContent()).toBe(w.exists);
    expect(await error(p, "#pin-card").textContent()).toBe("");
    expect(await p.page.locator("#pin-card form > :first-child").textContent()).toBe(w.exists);
    await inCard(p, { old: "1357" });
    expect(await error(p, "#pin-card").textContent()).toBe(w.nothing);
    p.api(() => [403, { error: "wrong_pin" }]);
    await inCard(p, { old: "1357", pin: "2580", again: "2580" });
    await expect.poll(() => error(p, "#pin-card").textContent()).toBe(w.wrong);
    p.api(() => [200, { saved: true }]);
    await inCard(p, { old: "1357", pin: "2580", again: "2580" });
    await expect.poll(() => said(p, "#pin-card").textContent()).toBe(w.changed);
    expect(p.calls.at(-1)).toEqual({ path: `${PIN}change`, body: { token: token("a"), pin: "1357", newPin: "2580" } });
  });

  it("lets a phone that had a PIN set a new one, after a manager cleared it", async () => {
    // the phone still remembers it has a PIN, so the window opens on "Change", which the server refuses without the old one
    const p = await stamps({ "nextap:card:cafe": token("a"), "nextap:pin:cafe": 1 });
    await p.page.locator(".pin-offer").click();
    const again = p.page.locator('#pin-card [data-pin="new"]');
    expect(await again.textContent()).toBe(w.cleared);
    await again.click();
    p.api(() => [200, { saved: true }]);
    await inCard(p, { pin: "3692", again: "3692" });
    await expect.poll(() => said(p, "#pin-card").textContent()).toBe(w.saved);
    expect(p.calls.at(-1)).toEqual({ path: `${PIN}set`, body: { token: token("a"), pin: "3692" } });
  });

  it('opens the same window from "Have a gift?" on a browser that keeps nothing, and hands the tap back', async () => {
    const p = await start({ storage: {}, scripts: ["morph-dialog"], width: 320 });
    // as cart.js does: the link under the empty bill, and its tap fetching the two files
    await p.page.evaluate(() => {
      document.querySelector("#page-cart")!.insertAdjacentHTML("afterbegin", '<button class="cart-act cart-have">Have a gift?</button>');
      document.querySelector(".cart-have")!.addEventListener("click", () => {
        if (document.querySelector('script[src$="gift-help.js"]')) return;
        for (const name of ["gift-help", "pin-card"]) document.body.appendChild(Object.assign(document.createElement("script"), { src: `/profile-assets/site/${name}.js`, async: false }));
      });
    });
    const link = p.page.locator(".cart-have"), win = p.page.locator("#gift-help[open]");
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await p.page.locator('script[src$="pin-card.js"]').count()).toBe(0);
    await link.click();
    await win.locator(".pin-unlock input[name=phone]").waitFor();
    // closed with nothing done: back on the link, and the next tap opens the same one window
    await p.page.keyboard.press("Escape");
    await expect.poll(() => win.count()).toBe(0);
    await expect.poll(() => link.evaluate((element) => element === document.activeElement)).toBe(true);
    await link.click();
    await win.locator(".pin-unlock input[name=phone]").waitFor();
    expect(await p.page.locator("#gift-help").count()).toBe(1);
    p.api(() => [200, { ...count, token: token("b"), code: "w1.code" }]);
    await inCard(p, { phone: "01012345678", pin: "1357" }, "#gift-help");
    await expect.poll(() => said(p, "#gift-help").textContent()).toBe(w.got);
    expect(await stored(p, "nextap:stamps:cafe")).toMatchObject({ code: "w1.code" });
    // stamps.js paints the card: the link stays under the open window (it flies back to it), then goes
    await p.page.evaluate(() => { document.querySelector("#cart-stamps")!.innerHTML = '<section><button class="cart-code">Show my code</button></section>'; });
    expect(await link.isVisible()).toBe(true);
    await p.page.locator("#cart-stamps .pin-offer").waitFor();
    await win.locator(".pay-btn[data-md-close]").click();
    await expect.poll(() => win.count()).toBe(0);
    expect(await link.isVisible()).toBe(false);
    await expect.poll(() => p.page.locator(".cart-code").evaluate((element) => element === document.activeElement)).toBe(true);
    expect(p.errors).toEqual([]);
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
