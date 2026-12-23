// Owns the owner editors' page currency helpers: default, labels, card prices, and switching currency.
import { describe, expect, it } from "vitest";
import { CURRENCY_CHOICES, CURRENCY_NAMES, cardPrice, cardPriceAmount, currencyLabel, pageCurrency, withCurrency } from "../../apps/owner/screens/live-editor/editors/currency";
import { PAGE_CURRENCIES } from "../../workers/phase1-foundation/src/domain/profile-visitor-settings";
import type { ProfileModel } from "../../apps/owner/screens/live-editor/profile-model";

describe("owner page currency", () => {
  it("defaults to EGP and offers exactly the worker's currencies, each with a name", () => {
    expect(pageCurrency({})).toBe("EGP");
    expect(pageCurrency({ currency: "XYZ" })).toBe("EGP");
    expect(pageCurrency({ currency: "SAR" })).toBe("SAR");
    expect(CURRENCY_CHOICES).toEqual(Object.keys(PAGE_CURRENCIES));
    for (const code of CURRENCY_CHOICES) expect(CURRENCY_NAMES[code].en && CURRENCY_NAMES[code].ar).toBeTruthy();
  });

  it("labels prices as the public page does", () => {
    expect(currencyLabel(undefined, "en")).toBe("EGP");
    expect(currencyLabel("EGP", "ar")).toBe("ج.م");
    expect(currencyLabel("AED", "ar")).toBe(PAGE_CURRENCIES.AED.ar);
  });

  it("stores and reads card prices in the page currency", () => {
    expect(cardPrice("60", "SAR")).toBe("60.00 SAR");
    expect(cardPrice("", "SAR")).toBe("");
    expect(cardPriceAmount("60.00 EGP")).toBe("60.00");
    expect(cardPriceAmount("60.00 SAR")).toBe("60.00");
    expect(cardPriceAmount("Ask us")).toBe("Ask us");
  });

  it("moves every card price to the new currency without converting amounts", () => {
    const model = { services: [{ title: "Cut", price: "60.00 EGP" }, { title: "Free", price: "Ask us" }, { title: "None" }] } as unknown as ProfileModel;
    const next = withCurrency(model, "USD");
    expect(next.currency).toBe("USD");
    expect(next.services.map((service) => service.price)).toEqual(["60.00 USD", "Ask us", undefined]);
    expect(model.services[0]!.price).toBe("60.00 EGP");
  });
});
