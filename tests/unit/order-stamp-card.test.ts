// Owns the owner app's delivery and pickup order card data and the guest-card share helpers (WhatsApp number, count
// message, private card address); excludes the Worker routes (tests/integration/phase1-loyalty-orders.test.ts).
import { stampFields } from "@/apps/owner/screens/order-card-state";
import { friendsText, groupText, onlyGroupText, readConfirm } from "@/apps/owner/screens/order-stamp";
import { orderSteps } from "@/apps/owner/screens/order-steps";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { readPagerOrder } from "../../apps/owner/screens/pager-order";
import { callLink, cardAddress, countMessage, latinDigits, readOrderStamp, stampsTowardNext, whatsappLink, whatsappNumber } from "../../apps/owner/screens/guest-card-share";
import { ShareCard } from "../../apps/owner/screens/counter/share-card";

const encode = (value: unknown) => `#order=${Buffer.from(JSON.stringify(value)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
const id = "0d4b7c1e-2f3a-4b5c-8d6e-7f8091a2b3c4";
const token = "A".repeat(43);

describe("delivery and pickup order card", () => {
  it("reads the mode, the guest's number, the address and the stamp mark", () => {
    expect(readPagerOrder(encode({ table: "", name: "Ali", items: [], id, mode: "delivery", phone: "01012345678", details: "12 Nile St", stamp: true })))
      .toMatchObject({ mode: "delivery", phone: "01012345678", details: "12 Nile St", stamp: true, id });
  });
  it("drops a number that is not plain digits, and a stamp mark without a number or order id", () => {
    const odd = readPagerOrder(encode({ table: "", items: [], id, mode: "pickup", phone: "call me", stamp: true }))!;
    expect(odd.mode).toBe("pickup"); expect(odd.phone).toBeUndefined(); expect(odd.stamp).toBeUndefined();
    expect(readPagerOrder(encode({ table: "", items: [], mode: "pickup", phone: "01012345678", stamp: true }))!.stamp).toBeUndefined();
  });
  it("keeps a table order a table order: a number the guest gave stays, an unknown mode and a stamp mark without an id go", () => {
    const table = readPagerOrder(encode({ table: "4", items: [], phone: "01012345678", mode: "boat", stamp: true }))!;
    expect(table).not.toHaveProperty("mode"); expect(table.phone).toBe("01012345678"); expect(table).not.toHaveProperty("stamp");
  });
  it("marks a table order with no number for a stamp by typed number, only with its id", () => {
    expect(readPagerOrder(encode({ table: "4", items: [], id, stampByPhone: true }))!.stampByPhone).toBe(true);
    expect(readPagerOrder(encode({ table: "4", items: [], stampByPhone: true }))!.stampByPhone).toBeUndefined();
    expect(readPagerOrder(encode({ table: "", items: [], id, mode: "delivery", phone: "01012345678", stampByPhone: true }))!.stampByPhone).toBeUndefined();
  });
});

describe("a group order's stamps, as the Worker answered", () => {
  const card = { firstName: "Mona", stamps: 3, stampsNeeded: 5, rewardsReady: 0 };
  const answer = (groupStamped?: number) => readConfirm({ stamp: { ok: true, card, rewardEn: "", rewardAr: "", ...(groupStamped === undefined ? {} : { groupStamped }) } }, false).stamp!;
  it("counts the cards that were stamped, not the ones asked for: a friend with a stamp a short while ago is skipped", () => {
    expect(stampFields(answer(2), 2).groupDone).toBe(2);
    expect(stampFields(answer(1), 2).groupDone).toBe(1);
    expect(stampFields(answer(0), 2).groupDone).toBe(0);
    expect(stampFields(answer(), 2).groupDone).toBe(2); // an older Worker says no number
    expect(stampFields(answer(0), 0).groupDone).toBeNull();
    expect(groupText(2, 2, false)).toBe(" · 2 group cards");
    expect(groupText(1, 2, false)).toBe(" · 1 of 2 group cards");
    expect(groupText(2, 2, true)).toBe(" · بطاقتان من المجموعة");
    expect(groupText(null, 0, false)).toBe("");
  });
  it("still says the friends were stamped when the guest who ordered was refused", () => {
    const refused = readConfirm({ stamp: { ok: false, error: "too_soon", groupStamped: 2 } }, false).stamp!;
    expect(stampFields(refused, 2)).toMatchObject({ groupDone: 2, stampError: { code: "too_soon" } });
    expect(onlyGroupText(2, false)).toBe("Stamped 2 group cards.");
    expect(onlyGroupText(2, true)).toBe("تم ختم بطاقتين من المجموعة.");
  });
  it("reaches the cashier's phone for a group of any size the server takes: past nine friends the count was lost, so nobody but the sender was stamped", () => {
    const context: Record<string, unknown> = { self: { addEventListener: () => undefined, location: { origin: "https://x.test" } }, caches: {}, Date, JSON, Number, Math, Array, String };
    runInNewContext(readFileSync(new URL("../../apps/owner/public/pager-sw.js", import.meta.url), "utf8"), context);
    const read = (g: unknown) => (context.readOrder as (payload: unknown) => { order: { groupStamps?: number } })({ table: "4", items: [], o: id, ph: "01012345678", s: 1, g }).order.groupStamps;
    expect([1, 9, 10, 30, 31, 0, "4"].map(read)).toEqual([1, 9, 10, 30, undefined, undefined, undefined]);
    expect(readPagerOrder(encode({ table: "4", items: [], id, phone: "01012345678", stamp: true, groupStamps: 30 }))!.groupStamps).toBe(30);
  });
  it("names the friends after the number the stamp goes to", () => {
    expect([0, 1, 2].map((count) => friendsText(count, false))).toEqual(["", " and 1 friend", " and 2 friends"]);
    expect([1, 2, 3, 11].map((count) => friendsText(count, true))).toEqual([" وإلى صاحب واحد", " وإلى صاحبين", " وإلى 3 أصحاب", " وإلى 11 صاحبًا"]);
  });
});

describe("guest card sharing", () => {
  it("turns stored numbers into WhatsApp numbers and refuses a local number with no country", () => {
    expect(whatsappNumber("01012345678")).toBe("201012345678");
    expect(whatsappNumber("966501234567")).toBe("966501234567");
    expect(whatsappNumber("0501234567")).toBeNull();
    expect(whatsappLink("01012345678", "Hi & bye")).toBe("https://wa.me/201012345678?text=Hi%20%26%20bye");
    expect(whatsappLink("0501234567", "x")).toBeNull();
  });
  it("puts the private token after # on the page address, and refuses bad tokens", () => {
    expect(cardAddress("https://nextap.example/b/cafe", token)).toBe(`https://nextap.example/b/cafe#card=${token}`);
    expect(cardAddress("/local/live/b/cafe", token, "http://127.0.0.1:5174")).toBe(`http://127.0.0.1:5174/local/live/b/cafe#card=${token}`);
    expect(cardAddress("javascript:alert(1)", token)).toBeNull();
    expect(cardAddress(null, token)).toBeNull();
    expect(cardAddress("https://nextap.example/b/cafe", "short")).toBeNull();
  });
  it("writes the thank-you message in English and Arabic: who thanks them, which stamp, how many are left", () => {
    expect(countMessage({ ar: false, firstName: "Ali", stamps: 3, stampsNeeded: 8, rewardsReady: 0, place: "Cafe Nile", reward: "free latte", link: "https://x/b/c#card=t" }))
      .toBe("Hi Ali, thank you from Cafe Nile!\nThis is your stamp 3 of 8. 5 more to get: free latte.\nYour card: https://x/b/c#card=t");
    // No reward name or place (any kind of business): plain words.
    expect(countMessage({ ar: false, stamps: 1, stampsNeeded: 5, rewardsReady: 0 })).toBe("Hi, thank you!\nThis is your stamp 1 of 5. 4 more to get your reward.");
    expect(countMessage({ ar: false, firstName: "Ali", stamps: 0, stampsNeeded: 8, rewardsReady: 1, reward: "free latte" }))
      .toBe("Hi Ali, thank you!\nYour free latte is ready. Show this message on your next visit.");
    expect(countMessage({ ar: true, firstName: "سارة", stamps: 3, stampsNeeded: 8, rewardsReady: 0, place: "كافيه النيل", reward: "مشروب مجاني" }))
      .toBe("أهلًا سارة، شكرًا لك من كافيه النيل!\nهذا ختمك رقم 3 من 8. باقي 5 أختام للحصول على مشروب مجاني.");
    expect(countMessage({ ar: true, stamps: 7, stampsNeeded: 8, rewardsReady: 0 })).toBe("أهلًا، شكرًا لك!\nهذا ختمك رقم 7 من 8. باقي ختم واحد للحصول على هديتك.");
    expect(countMessage({ ar: true, stamps: 1, stampsNeeded: 3, rewardsReady: 0 })).toContain("باقي ختمان");
    expect(countMessage({ ar: true, stamps: 1, stampsNeeded: 13, rewardsReady: 0 })).toContain("باقي 12 ختمًا");
    expect(countMessage({ ar: true, stamps: 8, stampsNeeded: 8, rewardsReady: 1, reward: "مشروب مجاني" }))
      .toBe("أهلًا، شكرًا لك!\nهديتك جاهزة: مشروب مجاني. اعرض هذه الرسالة في زيارتك القادمة.");
  });
  it("reads the free item inside the sentence, whatever the owner named it", () => {
    const message = (reward: string, rewardsReady: number) => countMessage({ ar: false, stamps: 1, stampsNeeded: 8, rewardsReady, reward });
    expect(message("A free Espresso", 0)).toContain("7 more to get: a free Espresso.");
    expect(message("A free Espresso", 1)).toContain("Your free Espresso is ready.");
  });
  it("reads a number typed with Arabic digits", () => {
    expect(latinDigits("٠١٠ ١٢٣ ٤٥٦٧٨")).toBe("010 123 45678");
    expect(latinDigits("۰۹۱۲")).toBe("0912");
  });
  it("reads the order stamp answer for the card", () => {
    const answer = { card: { firstName: "Ali", stamps: 1, stampsNeeded: 8, rewardsReady: 0 }, rewardEn: "A free drink", rewardAr: "مشروب مجاني",
      link: { token, url: "https://nextap.example/b/cafe" } };
    // the card link stays out of the message for now (owner, Dec 12): the count goes as text only
    expect(readOrderStamp(answer, true, "Cafe")).toEqual({ ok: true, card: answer.card, reward: "مشروب مجاني", place: "Cafe", link: null, freeLink: null });
  });
  it("gives the cashier one WhatsApp button showing the guest's number, the message shown under it, no card link and no QR code", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const html = renderToStaticMarkup(createElement(ShareCard, { ar: false, phone: "01012345678", place: "Cafe Nile", reward: "free latte",
      card: { firstName: "Ali", stamps: 3, stampsNeeded: 8, rewardsReady: 0 } }));
    expect(html).toContain("Send on WhatsApp");
    expect(html).toMatch(/<span dir="ltr"[^>]*>01012345678<\/span>/);
    expect(html).toContain("https://wa.me/201012345678?text=");
    expect(decodeURIComponent(html)).toContain("This is your stamp 3 of 8. 5 more to get: free latte.");
    expect(html).not.toMatch(/card=|<img|Share card/);
  });
  it("lets the free-item link, one word of about 100 letters, wrap inside the phone's width", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const freeLink = `https://cafe.example/b/slow-tuesday/free#t=${"A".repeat(64)}`;
    const html = renderToStaticMarkup(createElement(ShareCard, { ar: true, phone: "01012345678", card: { firstName: "هنا", stamps: 8, stampsNeeded: 8, rewardsReady: 1 }, freeLink }));
    const message = /<p dir="auto" class="([^"]*)">([^<]*)<\/p>/.exec(html)!;
    expect(message[2]).toContain(freeLink);
    // "anywhere", not break-words: only it also lets the boxes around the message stay as narrow as the phone
    expect(message[1]!.split(" ")).toContain("[overflow-wrap:anywhere]");
  });
});

describe("order card layout", () => {
  it("shows a delivery order's number as a WhatsApp chat link, the address, and that Confirm adds the stamp", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { MemoryRouter } = await import("react-router-dom");
    const { OrderPage } = await import("../../apps/owner/screens/order-page");
    const hash = encode({ table: "", name: "Ali", items: [{ n: "Tea", q: 1 }], id, mode: "delivery", phone: "01012345678", details: "12 Nile St", stamp: true, receivedAt: 1 });
    const html = (onStamp?: () => Promise<never>) => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [`/x${hash}`] },
      createElement(OrderPage, { locale: "en", onMark: async () => ({}), ...(onStamp ? { onStamp } : {}) })));
    const shown = html(async () => { throw new Error("not called"); });
    expect(shown).toContain("Delivery · Ali");
    expect(shown).toContain('href="https://wa.me/201012345678"');
    expect(shown).toContain('Delivery address: </span><span dir="auto">12 Nile St</span>');
    expect(shown).toMatch(/Confirm also adds 1 stamp to <bdi dir="ltr">010•••678</);
    // one button for both (owner, Dec 22): the separate Stamp button shows only after a confirm that gave no stamp
    expect(shown).toContain(">Confirm order<");
    expect(shown).not.toContain("Stamp loyalty card");
    // Without a stamp route (or with loyalty off when the order came) nothing speaks of a stamp.
    expect(html()).not.toMatch(/stamp/i);
  });
  it("asks for the guest's WhatsApp number on a table order with loyalty on, in English and Arabic", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { MemoryRouter } = await import("react-router-dom");
    const { OrderPage } = await import("../../apps/owner/screens/order-page");
    const render = (order: Record<string, unknown>, locale: "en" | "ar" = "en", stamp = true) => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [`/x${encode(order)}`] },
      createElement(OrderPage, { locale, onMark: async () => ({}), ...(stamp ? { onStamp: async () => ({ ok: false as const, error: "offline" }) } : {}) })));
    const table = { table: "4", name: "Sara", items: [{ n: "Tea", q: 1 }], id, stampByPhone: true, receivedAt: 1 };
    const shown = render(table);
    expect(shown).toContain("Loyalty card: guest&#x27;s WhatsApp number");
    expect(shown).toMatch(/<input id="stamp-guest-phone" type="tel" inputMode="tel"[^>]*dir="ltr"/);
    expect(shown).toContain("Type it before you confirm, and Confirm adds the stamp.");
    // Confirm and Ignore stay for a table order whose guest gives no number.
    expect(shown).toContain(">Confirm order<");
    expect(render(table, "ar")).toContain("بطاقة الولاء: رقم واتساب العميل");
    // Loyalty off when the order came (no mark), or no stamp route: no number box.
    expect(render({ ...table, stampByPhone: false })).not.toContain("stamp-guest-phone");
    expect(render(table, "en", false)).not.toContain("stamp-guest-phone");
  });
});

describe("stamp count after the owner changes the stamps needed", () => {
  it("counts toward the next free item, not the raw total", () => {
    // 7 stamps, then the owner lowers 8 to 5: one free item ready and 2 toward the next.
    expect(stampsTowardNext({ stamps: 7, stampsNeeded: 5, rewardsReady: 1 })).toBe(2);
    expect(stampsTowardNext({ stamps: 4, stampsNeeded: 8, rewardsReady: 0 })).toBe(4);
    expect(stampsTowardNext({ stamps: 10, stampsNeeded: 5, rewardsReady: 2 })).toBe(0);
  });

  it("call links dial the number as typed or with its country code", () => {
    expect(callLink("01012345678")).toBe("tel:01012345678");
    expect(callLink("+20 101 234 5678")).toBe("tel:+201012345678");
  });
});

describe("a guest-cancelled order on the staff card", () => {
  // The card's state comes from taps (no DOM here), so this reads the rule in its source (owner, Dec 13: staff could
  // still press Stamp on a cancelled order and were told "No connection")
  const read = (name: string) => readFileSync(new URL(`../../apps/owner/screens/${name}`, import.meta.url), "utf8");
  it("offers no stamp once the order is known cancelled, and a cancelled answer shows the cancelled note", () => {
    const kept = { done: false, stamped: false, ignored: false, staffCancelled: false, made: false };
    const here = { confirmed: false, stamped: false, undone: false, stampError: false, cancelled: false };
    const facts = { ar: false, already: null, now: null, kept, here, canStamp: true, ownNumber: true };
    expect(orderSteps(facts)).toMatchObject({ cancelled: false, main: "confirm" });
    const guest = { cancelled: true, main: null, ignore: false, offerStamp: false, status: expect.stringContaining("The guest cancelled this order") };
    expect(orderSteps({ ...facts, already: { by: "", guestCancelled: true } })).toMatchObject(guest);
    expect(orderSteps({ ...facts, now: { state: "cancelled", cancelledBy: "guest" } })).toMatchObject(guest);
    expect(orderSteps({ ...facts, kept: { ...kept, done: true, staffCancelled: true } })).toMatchObject({ cancelled: true, main: null, offerStamp: false });
    // the number box, the group cards and the stamp retry all go with it
    const parts = read("order-card-parts.tsx");
    for (const part of ["canStamp && !cancelled && !stamped && !stampedBefore && typing", "canStamp && !cancelled && order?.groupStamps", "!stamped && !typing && !cancelled && ("]) expect(parts).toContain(part);
    // and the card draws those three from there, not its own
    for (const part of ["<GroupStamps card={card}", "<LoyaltyNumberForm card={card}", "<StampRetry card={card} />"]) expect(read("order-page.tsx")).toContain(part);
    expect(read("order-card-state.ts")).toContain('if (answer.error === "order_cancelled") { setAlready({ by: "", guestCancelled: true }); return; }');
  });
});
