// Sales "What to do" to a filled-in offer form: the address it travels in, the bundle it starts and the quiet-hour discount.
import { describe, expect, it } from "vitest";
import { comboStart } from "../../apps/owner/screens/live-editor/editors/offer-combo";
import { offerHash, readOfferHash, type OfferStart } from "../../apps/owner/screens/live-editor/editors/offer-start";
import { dayDraft, dealOf } from "../../apps/owner/screens/live-editor/editors/order-deal-builder";

const menu = [{ id: "p1", title: { en: "Latte", ar: "لاتيه" } }, { id: "p2", title: { en: "Cookie", ar: "كوكيز" } },
  { id: "p3", title: { en: "Iced Spanish latte large", ar: "" } }];

describe("offer start", () => {
  it("survives the address, also with names that use its separators", () => {
    const starts: OfferStart[] = [
      { kind: "day", weekday: 2, from: 22, to: 24 },
      { kind: "combo", items: [{ id: "p1", name: "Latte: 1/2, hot #1" }, { name: "كوكيز" }] },
    ];
    for (const start of starts) expect(readOfferHash(offerHash(start))).toEqual({ start });
    expect(readOfferHash("#offers")).toEqual({ start: null });
    expect(readOfferHash("#sales")).toBeNull();
    for (const bad of ["#offers=day:9:1:3", "#offers=day:1:14", "#offers=combo:%E0%A4%A", "#offers=what"]) expect(readOfferHash(bad)).toEqual({ start: null });
  });

  it("starts a bundle with both items and a title from their names, leaving the price to the owner", () => {
    const { fill } = comboStart([{ id: "p1", name: "Latte" }, { name: "Cookie" }], menu, "en");
    expect(fill).toMatchObject({ productIds: ["p1", "p2"], title: "Latte + Cookie", titleAr: "لاتيه + كوكيز", badge: "combo" });
    expect(fill).not.toHaveProperty("price");
    // too long for a title, and no Arabic name for one of them
    expect(comboStart([{ id: "p3", name: "" }, { id: "p2", name: "" }], menu, "en").fill).toMatchObject({ title: "Combo", titleAr: "" });
  });

  it("opens empty and names the item that is no longer on the menu", () => {
    const start = comboStart([{ id: "p1", name: "Latte" }, { id: "gone", name: "Cookie" }], menu, "en");
    expect(start.fill).toEqual({});
    expect(start.note).toContain("“Cookie” is no longer on your menu");
  });

  it("fills the quiet day and hours and is not a saved offer until the owner types a percent", () => {
    const draft = dayDraft({ weekday: 2, from: 22, to: 24 }, "dabc");
    expect(typeof dealOf(draft, "en")).toBe("string");
    expect(dealOf({ ...draft, off: "15" }, "en")).toEqual({ id: "dabc", kind: "order_off", on: true, days: [2], hours: [1320, 0], pct: 15 });
  });
});
