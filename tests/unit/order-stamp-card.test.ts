// Owns the owner app's delivery and pickup order card data and the guest-card share helpers (WhatsApp number, count
// message, private card address); excludes the Worker routes (tests/integration/phase1-loyalty-orders.test.ts).
import { describe, expect, it } from "vitest";
import { readPagerOrder } from "../../apps/owner/screens/pager-order";
import { cardAddress, countMessage, readOrderStamp, whatsappLink, whatsappNumber } from "../../apps/owner/screens/guest-card-share";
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
  it("keeps a table order as it was", () => {
    const table = readPagerOrder(encode({ table: "4", items: [], phone: "01012345678", mode: "boat", stamp: true }))!;
    expect(table).not.toHaveProperty("mode"); expect(table).not.toHaveProperty("phone"); expect(table).not.toHaveProperty("stamp");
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
  it("writes the count message in English and Arabic", () => {
    expect(countMessage({ ar: false, firstName: "Ali", stamps: 3, stampsNeeded: 8, rewardsReady: 0, place: "Cafe Nile", link: "https://x/b/c#card=t" }))
      .toBe("Hi Ali, you have 3 of 8 stamps at Cafe Nile.\nYour card: https://x/b/c#card=t");
    expect(countMessage({ ar: true, stamps: 8, stampsNeeded: 8, rewardsReady: 1, reward: "مشروب مجاني" }))
      .toBe("أهلًا، معك 8 من 8 أختام.\nهديتك جاهزة: مشروب مجاني.");
  });
  it("reads the order stamp answer for the card", () => {
    const answer = { card: { firstName: "Ali", stamps: 1, stampsNeeded: 8, rewardsReady: 0 }, rewardEn: "A free drink", rewardAr: "مشروب مجاني",
      link: { token, url: "https://nextap.example/b/cafe" } };
    // the card link stays out of the message for now (owner, Dec 12): the count goes as text only
    expect(readOrderStamp(answer, true, "Cafe")).toEqual({ ok: true, card: answer.card, reward: "مشروب مجاني", place: "Cafe", link: null });
  });
  it("gives the cashier only Send count on WhatsApp, with the count as text, no card link and no QR code", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const html = renderToStaticMarkup(createElement(ShareCard, { ar: false, phone: "01012345678", place: "Cafe Nile", reward: "free latte",
      card: { firstName: "Ali", stamps: 3, stampsNeeded: 8, rewardsReady: 0 } }));
    expect(html).toContain("Send count on WhatsApp");
    expect(html).toContain("https://wa.me/201012345678?text=");
    expect(decodeURIComponent(html)).toContain("you have 3 of 8 stamps at Cafe Nile");
    expect(html).not.toMatch(/card=|<img|Share card/);
  });
});

describe("order card layout", () => {
  it("shows a delivery order's number as a WhatsApp chat link, the address and the Stamp button with its check note", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { MemoryRouter } = await import("react-router-dom");
    const { PagerOrderCard } = await import("../../apps/owner/screens/pager-order");
    const hash = encode({ table: "", name: "Ali", items: [{ n: "Tea", q: 1 }], id, mode: "delivery", phone: "01012345678", details: "12 Nile St", stamp: true, receivedAt: 1 });
    const html = (onStamp?: () => Promise<never>) => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [`/x${hash}`] },
      createElement(PagerOrderCard, { locale: "en", onMark: async () => true, ...(onStamp ? { onStamp } : {}) })));
    const shown = html(async () => { throw new Error("not called"); });
    expect(shown).toContain("Delivery · Ali");
    expect(shown).toContain('href="https://wa.me/201012345678"');
    expect(shown).toContain('Delivery address: </span><span dir="auto">12 Nile St</span>');
    expect(shown).toContain("Stamp only if this number matches the guest&#x27;s WhatsApp chat.");
    expect(shown).toContain("Stamp loyalty card");
    // Without a stamp route (or with loyalty off when the order came) there is no Stamp button.
    expect(html()).not.toContain("Stamp loyalty card");
  });
});
