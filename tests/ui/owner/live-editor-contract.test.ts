// Covers pure live-editor contract logic: bridge message parsing, sparse draft normalization, offer form conversion, and publish issue mapping.
import { describe, expect, it } from "vitest";
import { parseBridgeMessage } from "@/apps/owner/screens/live-editor/bridge-messages";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { choiceFrom, draftFromChoice } from "@/apps/owner/screens/live-editor/editors/offer-fields";
import { bundleDraftFrom } from "@/apps/owner/screens/live-editor/editors/offers-editor";
import { categorySelectionError } from "@/apps/owner/screens/live-editor/editors/catalog-products-editor";
import { sectionForMissingField } from "@/apps/owner/screens/live-editor/publish";

const rect = { x: 1, y: 2, width: 3, height: 4 };

describe("bridge messages", () => {
  it("accepts a numeric profile index and a string catalog id with context", () => {
    expect(parseBridgeMessage({ type: "nextap-editor:select", section: "services", item: 1, action: "edit", rect })).toMatchObject({ item: 1, context: null });
    expect(parseBridgeMessage({ type: "nextap-editor:select", section: "catalog-products", item: "p1", action: "add", rect, context: { category: "c1" } }))
      .toMatchObject({ item: "p1", context: { category: "c1" } });
  });

  it("reads the panel from ready and ignores unknown panels", () => {
    expect(parseBridgeMessage({ type: "nextap-editor:ready", panel: "catalog", sections: [] })).toMatchObject({ type: "nextap-editor:ready", panel: "catalog" });
    expect(parseBridgeMessage({ type: "nextap-editor:ready", panel: "admin" })).toMatchObject({ type: "nextap-editor:ready", panel: null });
  });

  it("reads which sections show sample content", () => {
    expect(parseBridgeMessage({ type: "nextap-editor:ready", panel: "home", sections: [{ id: "reviews", sample: true }, { id: "faq", sample: false }, { sample: true }] }))
      .toMatchObject({ sections: [{ id: "reviews", sample: true }, { id: "faq", sample: false }] });
  });

  it("rejects an empty string id and a fractional index", () => {
    expect(parseBridgeMessage({ type: "nextap-editor:select", section: "catalog-products", item: "", action: "edit", rect })).toBeNull();
    expect(parseBridgeMessage({ type: "nextap-editor:select", section: "services", item: 1.5, action: "edit", rect })).toBeNull();
  });
});

describe("profile normalization", () => {
  it("fills a sparse draft so every editor can read arrays and nested objects", () => {
    const model = normalizeProfileModel({ businessName: "Cafe" }, "ltr");
    expect(model.services).toEqual([]);
    expect(model.testimonials).toEqual([]);
    expect(model.contact.phone).toBe("");
    expect(model.actions.directions).toBe("");
    expect(model.about).toEqual({ heading: "", body: "" });
    expect(model.rating).toBe("");
    expect(model.brandName).toBe("Cafe");
  });

  it("keeps unknown fields so saves do not drop content", () => {
    const model = normalizeProfileModel({ businessName: "Cafe", orderCharges: { delivery: { taxPercent: 5 } } }, "ltr");
    expect(model.orderCharges).toEqual({ delivery: { taxPercent: 5 } });
  });
});

describe("offer form conversion", () => {
  it("stores a new price as one fixed price in minor units, with optional copy", () => {
    const draft = draftFromChoice({ mode: "price", amount: "80", badge: "hot", title: " A little extra ", description: "Save 1.00 EGP" }, ["p1"], 10_000, "en");
    expect(draft).toEqual({ productIds: ["p1"], discount: { type: "price", value: 8_000 }, badge: "hot", title: "A little extra", description: "Save 1.00 EGP" });
  });

  it("reads a stored fixed discount back as a new price", () => {
    const choice = choiceFrom({ id: "o", revision: 1, generation: 1, endsAtUtc: null, draft: { productIds: ["p1"], discount: { type: "fixed", value: 2_000 }, badge: null } }, 10_000);
    expect(choice).toEqual({ mode: "price", amount: "80", badge: null, title: "", description: "" });
  });

  it("rejects a percent outside 1 to 99 and a new price that is not lower", () => {
    expect(() => draftFromChoice({ mode: "percent", amount: "100", badge: null }, ["p1"], 10_000, "en")).toThrow();
    expect(() => draftFromChoice({ mode: "price", amount: "100", badge: null }, ["p1"], 10_000, "en")).toThrow();
  });
});

describe("multi-product offers", () => {
  it("keeps every product in a percent offer and allows up to 90 percent", () => {
    expect(draftFromChoice({ mode: "percent", amount: "90", badge: null }, ["a", "b"], null, "en")).toEqual({ productIds: ["a", "b"], discount: { type: "percent", value: 90 }, badge: null });
    expect(() => draftFromChoice({ mode: "percent", amount: "91", badge: null }, ["a"], null, "en")).toThrow();
  });

  it("stores one new price over several products", () => {
    expect(draftFromChoice({ mode: "price", amount: "50", badge: null }, ["a", "b"], null, "en")).toEqual({ productIds: ["a", "b"], discount: { type: "price", value: 5_000 }, badge: null });
  });
});

describe("live editor catalog forms", () => {
  it("builds a fixed-price bundle draft from title, description, products and bundle price", () => {
    expect(bundleDraftFrom({ title: " Morning pair ", description: "Coffee and pastry", productIds: ["coffee", "pastry"], price: "125.50" }, "en"))
      .toEqual({ title: "Morning pair", description: "Coffee and pastry", productIds: ["coffee", "pastry"], discount: { type: "price", value: 12_550 }, badge: null });
    expect(() => bundleDraftFrom({ title: "", description: "", productIds: ["coffee"], price: "10" }, "en")).toThrow("Type the offer name.");
    expect(bundleDraftFrom({ title: "", titleAr: " عرض الصبح ", description: "", productIds: ["coffee"], price: "10" }, "ar")).toMatchObject({ title: "عرض الصبح", titleAr: "عرض الصبح" });
    expect(() => bundleDraftFrom({ title: "Offer", description: "", productIds: [], price: "10" }, "en")).toThrow();
  });

  it("adds the chosen tags, the ready-in fact and the bundle's own option groups to the draft", () => {
    const draft = bundleDraftFrom({
      title: "Family box", description: "", productIds: ["coffee", "pastry"], price: "17.50", badge: "combo", stickerText: { en: "COMBO", ar: "كومبو" },
      tags: ["combo"], readyMinutes: "10",
      options: [{ id: "drink", title: { en: "Choose your drink" }, values: [{ en: "Latte" }, { en: "Iced latte" }] }],
    }, "en");
    expect(draft.details).toEqual({
      tags: [{ en: "Combo", ar: "كومبو" }],
      facts: [{ label: { en: "Ready in", ar: "جاهز خلال" }, value: { en: "10 min", ar: "10 دقيقة" } }],
    });
    expect(draft.options).toEqual([{ id: "drink", title: { en: "Choose your drink" }, values: [{ en: "Latte" }, { en: "Iced latte" }] }]);
  });

  it("keeps a bundle without tags, ready time or option groups as before", () => {
    const draft = bundleDraftFrom({ title: "Morning pair", description: "", productIds: ["coffee"], price: "10", tags: [], readyMinutes: " ", options: [] }, "en");
    expect(draft).not.toHaveProperty("details");
    expect(draft).not.toHaveProperty("options");
  });

  it("refuses a bundle ready time outside 1 to 999 minutes and an option group without a choice", () => {
    const base = { title: "Family box", description: "", productIds: ["coffee"], price: "10" };
    expect(() => bundleDraftFrom({ ...base, readyMinutes: "0" }, "en")).toThrow("from 1 to 999");
    expect(() => bundleDraftFrom({ ...base, readyMinutes: "1000" }, "en")).toThrow("from 1 to 999");
    expect(() => bundleDraftFrom({ ...base, options: [{ id: "drink", title: { en: "Drink" }, values: [] }] }, "en")).toThrow("Each option needs a name");
  });

  it("keeps bundle text inside the offer card's three lines", () => {
    const base = { productIds: ["coffee"], price: "10" };
    const twoLineDescription = "Add a pastry to any latte, save 2.00 EGP on the pair";
    expect(() => bundleDraftFrom({ ...base, title: "A little extra", description: twoLineDescription }, "en")).not.toThrow();
    expect(() => bundleDraftFrom({ ...base, title: "A better morning", description: twoLineDescription }, "en")).toThrow("With a two-line title");
    expect(() => bundleDraftFrom({ ...base, title: "A better morning", description: "Coffee and pastry" }, "en")).not.toThrow();
    expect(() => bundleDraftFrom({ ...base, title: "x".repeat(29), description: "" }, "en")).toThrow("28 characters");
  });

  it("requires at least one category and reports the missing selection in English and Arabic", () => {
    expect(categorySelectionError([], "en")).toBe("Choose at least one category.");
    expect(categorySelectionError([], "ar")).toBe("اختر فئة واحدة على الأقل.");
    expect(categorySelectionError(["coffee"], "en")).toBeNull();
  });
});

describe("publish issues", () => {
  it("maps Worker missing fields to the section the owner can open", () => {
    expect(sectionForMissingField("businessName")).toBe("profile-hero");
    expect(sectionForMissingField("contact.phone")).toBe("add-contact");
    expect(sectionForMissingField("unknownThing")).toBeNull();
  });
});
