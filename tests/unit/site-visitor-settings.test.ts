// Code review decisions C12, O10, O11: the item window's photo list, the owner's wording of the messages visitors send,
// and the business currency, from the profile through the site data to the browser scripts.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { siteDataForProfile } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { siteDataFixture } from "../../workers/phase1-foundation/src/profile-ui/site/site-data-fixture";
import { SITE_MESSAGE_DEFAULTS, siteMessages } from "../../workers/phase1-foundation/src/profile-ui/site/site-messages";
import { validateProfileVisitorSettings } from "../../workers/phase1-foundation/src/domain/profile-visitor-settings";
import type { SiteData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";
import { serviceCtaLink } from "../../workers/phase1-foundation/src/profile-ui/site/site-cta";

const siteDir = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const NOW = Date.parse("2026-12-08T18:35:00Z");

function loadAdapter() {
  const context = createContext({});
  runInContext(readFileSync(new URL("catalog-data.js", siteDir), "utf8"), context);
  return (context as unknown as { SiteCatalogData: { map(data: SiteData, now: number): { PRODUCTS: Array<{ id: string; morePhotos: string[] }> } } }).SiteCatalogData;
}

function loadCartOrder() {
  const context = createContext({ URL });
  runInContext(readFileSync(new URL("../profile-cart-routing.js", siteDir), "utf8"), context);
  runInContext(readFileSync(new URL("cart-order.js", siteDir), "utf8"), context);
  return (context as unknown as { SiteCartOrder: {
    orderMessage(input: Record<string, unknown>): string;
    detailsText(modeId: string, language: string, address: string, pickupTime?: string, words?: Record<string, string>): string;
  } }).SiteCartOrder;
}

// The Book now link of the first service card, as the server builds it at publish (site-cta.ts), and its message.
function bookNowHref(profile: Partial<BusinessProfileViewModel>, service: string): string {
  const first = { ...northsideDemoProfile.services[0]! };
  delete first.price;
  const model: BusinessProfileViewModel = { ...northsideDemoProfile, ...profile, services: [{ ...first, title: service }] } as BusinessProfileViewModel;
  return decodeURIComponent(serviceCtaLink(model, model.services[0]!).href.split("?text=")[1] ?? "");
}

describe("item window photos", () => {
  it("gives an item with one photo no further photos, and an item with a list the photos after its own, then its choices' photos", () => {
    const products = loadAdapter().map(siteDataFixture, NOW).PRODUCTS;
    // the demo's coffees offer Iced with its own photo, the iced caramel photo
    const iced = "/profile-assets/site/assets/iced-caramel-window.avif";
    expect(products.find((p) => p.id === "cappuccino")?.morePhotos).toEqual(["/profile-assets/site/assets/espresso-bar-window.avif", "/profile-assets/site/assets/flat-white-window.avif", iced]);
    expect(products.find((p) => p.id === "flat-white")?.morePhotos).toEqual([iced]);
    expect(products.find((p) => p.id === "avocado-toast")?.morePhotos).toEqual([]);
  });
});

describe("messages visitors send", () => {
  it("keeps the browser's built-in words equal to the defaults the server sends", () => {
    const helpers = loadCartOrder();
    for (const language of ["en", "ar"] as const) {
      const words = siteMessages(language, undefined);
      const order = { language, modeId: "delivery", details: "Street 1", orderNo: "NS-1", totalMinor: 1000, currency: "EGP",
        items: [{ name: "Tea", qty: 1, options: [], priceMinor: 1000 }],
        rows: { tax: { percent: 14, minor: 100 }, service: { minor: 50 }, deliveryFee: { minor: 70 } } };
      for (const modeId of ["dine_in", "delivery", "pickup"]) {
        expect(helpers.orderMessage({ ...order, modeId, words })).toBe(helpers.orderMessage({ ...order, modeId }));
        expect(helpers.detailsText(modeId, language, "", "", words)).toBe(helpers.detailsText(modeId, language, ""));
      }
      expect(helpers.detailsText("pickup", language, "", "Fri 5 PM", words)).toBe(helpers.detailsText("pickup", language, "", "Fri 5 PM"));
    }
  });

  it("writes the pickup time after its label with the language's own comma, once", () => {
    const { detailsText } = loadCartOrder();
    const line = (language: "en" | "ar", pickupLabel?: string) => detailsText("pickup", language, "", "Fri 5 PM", siteMessages(language, pickupLabel ? { pickupLabel } : undefined));
    expect(line("ar")).toBe("استلام، Fri 5 PM");
    expect(line("en")).toBe("Pickup, Fri 5 PM");
    expect(line("ar", "ميعادك،")).toBe("ميعادك، Fri 5 PM");
    expect(line("en", "Ready at,")).toBe("Ready at, Fri 5 PM");
  });

  it("uses the owner's wording where it is set and the language default elsewhere", () => {
    const messages = siteMessages("ar", { hello: "  أهلاً، عايز أطلب:  ", total: " " });
    expect(messages.hello).toBe("أهلاً، عايز أطلب:");
    expect(messages.total).toBe(SITE_MESSAGE_DEFAULTS.ar.total);
    const text = loadCartOrder().orderMessage({ language: "ar", modeId: "pickup", details: "x", orderNo: "1", totalMinor: 0, currency: "ج.م",
      items: [], rows: { tax: null, service: null, deliveryFee: null }, words: messages });
    expect(text.startsWith("أهلاً، عايز أطلب:\n")).toBe(true);
  });

  it("sends Book now in the page language, or in the owner's words", () => {
    const page = { businessName: "Northside", contact: { phone: "", whatsapp: "https://wa.me/201000000000" } };
    expect(bookNowHref(page, "Catering")).toBe("Hi Northside, I'd like to book: Catering");
    expect(bookNowHref({ ...page, language: "ar", direction: "rtl" }, "تموين")).toBe("مرحبًا Northside، أود حجز: تموين");
    expect(bookNowHref({ ...page, visitorMessages: { bookNow: "Hello {business}! Is {service} free this week?" } }, "Catering"))
      .toBe("Hello Northside! Is Catering free this week?");
  });

  it("puts the resolved messages in the page data", () => {
    const data = siteDataForProfile({ ...northsideDemoProfile, visitorMessages: { confirms: "We confirm by phone." } });
    expect(data.messages?.confirms).toBe("We confirm by phone.");
    expect(data.messages?.bookNow).toBe(SITE_MESSAGE_DEFAULTS.en.bookNow);
  });
});

describe("business currency", () => {
  it("shows EGP until the owner chooses, then the chosen currency in the page language", () => {
    expect(siteDataForProfile(northsideDemoProfile)).toMatchObject({ currency: "EGP", currencyCode: "EGP" });
    expect(siteDataForProfile({ ...northsideDemoProfile, currency: "SAR" })).toMatchObject({ currency: "SAR", currencyCode: "SAR" });
    expect(siteDataForProfile({ ...northsideDemoProfile, currency: "SAR", language: "ar", direction: "rtl" })).toMatchObject({ currency: "ر.س", currencyCode: "SAR" });
    // a real catalog takes the business currency too, not the demo's
    expect(siteDataForProfile({ ...northsideDemoProfile, currency: "AED" }, null).currency).toBe("AED");
  });
});

describe("visitor settings validation", () => {
  it("accepts the listed currencies and known message parts, and refuses anything else", () => {
    expect(() => validateProfileVisitorSettings({})).not.toThrow();
    expect(() => validateProfileVisitorSettings({ currency: "USD", visitorMessages: { bookNow: "Hi {business}", total: "Sum" } })).not.toThrow();
    expect(() => validateProfileVisitorSettings({ currency: "KWD" })).toThrow(expect.objectContaining({ code: "invalid_profile_currency" }));
    expect(() => validateProfileVisitorSettings({ currency: "egp" })).toThrow();
    expect(() => validateProfileVisitorSettings({ visitorMessages: { greeting: "x" } })).toThrow(expect.objectContaining({ code: "invalid_visitor_messages" }));
    expect(() => validateProfileVisitorSettings({ visitorMessages: { hello: 5 } })).toThrow();
    expect(() => validateProfileVisitorSettings({ visitorMessages: { hello: "x".repeat(301) } })).toThrow();
    expect(() => validateProfileVisitorSettings({ visitorMessages: [] })).toThrow();
  });
});
