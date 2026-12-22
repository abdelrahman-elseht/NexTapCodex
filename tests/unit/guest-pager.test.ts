import { describe, expect, it } from "vitest";
import { guestPushJson, guestPushPayload, pushGuest } from "../../workers/phase1-foundation/src/domain/guest-pager";
import { orderPrepMinutes, type PricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";
import { readyInMinutes } from "../../workers/phase1-foundation/src/domain/late-order";

const keys = { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" };
const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys };
const credentials = { publicKey: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", subject: "mailto:pager@example.test" };

describe("the guest's push subscription", () => {
  it("keeps the endpoint, keys, page and language, and nothing else a page sends", () => {
    expect(JSON.parse(guestPushJson({ sub: { ...sub, extra: "x" }, path: "/b/cafe/ar", lang: "ar" })!)).toEqual({ e: sub.endpoint, k: keys.p256dh, a: keys.auth, p: "/b/cafe/ar", l: "ar" });
    expect(JSON.parse(guestPushJson({ sub, path: "/b/cafe", lang: "fr" })!).l).toBe("en");
  });
  it("refuses an address that is not a browser's push service, broken keys, and a page that is not a guest page", () => {
    for (const bad of [{ sub: { ...sub, endpoint: "https://example.com/x" }, path: "/b/cafe" }, { sub: { ...sub, endpoint: "http://fcm.googleapis.com/x" }, path: "/b/cafe" },
      { sub: { ...sub, keys: { ...keys, auth: "not base64!" } }, path: "/b/cafe" }, { sub: { endpoint: sub.endpoint }, path: "/b/cafe" }, { sub, path: "//example.com" }, { sub, path: "/owner" }, { path: "/b/cafe" }]) {
      expect(guestPushJson(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("the push itself", () => {
  const json = guestPushJson({ sub, path: "/b/cafe", lang: "ar" });
  it("says the same whether a waiter brings the order or the guest collects it, in the page's language", () => {
    expect(guestPushPayload("ready", "o1", { p: "/b/cafe", l: "en" })).toEqual({ g: "ready", o: "o1", t: "Your order is ready", b: "Tap to open your order.", d: "ltr", u: "/b/cafe" });
    expect(guestPushPayload("ready", "o1", { p: "/b/cafe", l: "ar" })).toMatchObject({ t: "طلبك جاهز", d: "rtl" });
  });
  it("reports what the push service answered, with one more try after a fault and none after a refusal", async () => {
    const send = async (...answers: number[]) => {
      let calls = 0;
      const told = await pushGuest(json, "ready", "o1", credentials, (async () => { const status = answers[calls++]!; if (!status) throw new Error("dropped"); return new Response(null, { status }); }) as typeof fetch);
      return [told, calls];
    };
    expect(await send(201)).toEqual([true, 1]);
    expect(await send(503, 201)).toEqual([true, 2]);
    expect(await send(0, 201)).toEqual([true, 2]);
    expect(await send(0, 0)).toEqual([false, 2]);
    expect(await send(410)).toEqual([false, 1]);
  });
  it("answers false with no subscription or a broken one", async () => {
    const never = (async () => { throw new Error("not called"); }) as typeof fetch;
    expect(await pushGuest(null, "ready", "o1", credentials, never)).toBe(false);
    expect(await pushGuest("{", "ready", "o1", credentials, never)).toBe(false);
  });
});

describe("the guest's countdown", () => {
  const item = (id: string, minutes?: number) => ({ id, title: { en: id }, priceMinor: 100, ...(minutes ? { details: { facts: [{ label: { en: "Ready in" }, value: { en: `${minutes} min` } }] } } : {}) });
  const source = (over: Partial<PricingSource> = {}): PricingSource => ({ products: [item("tea"), item("latte", 10), item("pizza", 25)] as PricingSource["products"], categories: [],
    offers: [{ productIds: ["tea", "pizza"], priceMinor: 100, endsAtUtc: "2099-01-01" }], liveOffers: null, charges: null, deals: [], best: false, currency: "EGP", ...over });
  it("is the longest item's time and the owner's minutes; a bundle counts its longest item", () => {
    expect(orderPrepMinutes(source(), [{ id: "latte" }, { id: "pizza" }, { id: "tea" }])).toBe(25);
    expect(orderPrepMinutes(source(), [{ id: "latte" }, { id: "__bundle_offer_0" }])).toBe(25);
    expect(readyInMinutes(25, 5)).toBe(30);
    expect(readyInMinutes(25, null)).toBe(30);
    expect(readyInMinutes(25, 0)).toBe(25);
  });
  it("is none when no item has a time, so the guest is never promised one", () => {
    expect(orderPrepMinutes(source(), [{ id: "tea" }, {}, { id: "gone" }, { id: "__bundle_offer_9" }])).toBeNull();
    expect(readyInMinutes(null, 5)).toBeNull();
  });
});
