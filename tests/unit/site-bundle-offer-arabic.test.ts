// Covers a bundle offer's Arabic title and description: kept by the owner's draft, checked by the server like the English
// text, carried to the published offer, and picked by the page language on the guest page (with the page's own text when
// the Arabic is empty), including the second-language page. Excludes drawing the offer card (browser tests).
import { describe, expect, it } from "vitest";
import { bundleDraftFrom } from "@/apps/owner/screens/live-editor/editors/offers-editor";
import { offerProductIds } from "@/workers/phase1-foundation/src/domain/schedule-offers";
import { applyOfferEffectsToCatalog, liveOffersOf, type ScheduleSnapshotEffect } from "@/workers/phase1-foundation/src/domain/schedule-effects";
import type { PublishedCatalog } from "@/workers/phase1-foundation/src/domain/catalog";
import { translatedProfile } from "@/workers/phase1-foundation/src/domain/profile-translations";
import { northsideDemoProfile } from "@/workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { siteDataForProfile } from "@/workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfileAr } from "@/workers/phase1-foundation/src/profile-ui/site/site-demo-ar";

const catalog = {
  pageId: "page", revision: 1, categories: [],
  products: [
    { id: "latte", productCode: "l", title: { en: "Latte" }, description: {}, options: [], position: 1, statusLabels: [], imageAssetId: null, categoryIds: [], priceMinor: 540 },
    { id: "croissant", productCode: "c", title: { en: "Croissant" }, description: {}, options: [], position: 2, statusLabels: [], imageAssetId: null, categoryIds: [], priceMinor: 360 },
  ],
} as unknown as PublishedCatalog;
const payload = { productIds: ["latte", "croissant"], discount: { type: "price", value: 800 }, badge: null, title: "Morning duo", description: "Latte and croissant" };
const effect = (extra: Record<string, unknown>): ScheduleSnapshotEffect => ({ kind: "offer", generation: 1, payload: { ...payload, ...extra }, timezone: "UTC", endsAtUtc: "2099-01-01T00:00:00.000Z" });
const liveOffers = (extra: Record<string, unknown>) => liveOffersOf(applyOfferEffectsToCatalog(catalog, [effect(extra)]));
const AR = { titleAr: "ثنائي الصباح", descriptionAr: "لاتيه وكرواسون" };

describe("owner bundle draft", () => {
  const form = { productIds: ["latte", "croissant"], title: "Morning duo", description: "Latte and croissant", price: "8" };

  it("keeps the Arabic title and description, trimmed", () => {
    const draft = bundleDraftFrom({ ...form, titleAr: " ثنائي الصباح ", descriptionAr: " لاتيه وكرواسون " }, "en");
    expect(draft).toMatchObject({ title: "Morning duo", description: "Latte and croissant", ...AR });
  });

  it("leaves them out when empty", () => {
    const draft = bundleDraftFrom({ ...form, titleAr: " ", descriptionAr: "" }, "en");
    expect(draft).not.toHaveProperty("titleAr");
    expect(draft).not.toHaveProperty("descriptionAr");
  });

  it("refuses an Arabic title or description over the English limits", () => {
    expect(() => bundleDraftFrom({ ...form, titleAr: "ع".repeat(29) }, "en")).toThrow("Arabic title");
    expect(() => bundleDraftFrom({ ...form, descriptionAr: "ع".repeat(75) }, "en")).toThrow("Arabic description");
  });
});

describe("server validation", () => {
  const base = { productIds: ["latte"], discount: { type: "price", value: 500 }, badge: null };

  it("accepts the Arabic text at the English limits", () => {
    expect(offerProductIds({ ...base, titleAr: "ع".repeat(80), descriptionAr: "ع".repeat(160) })).toEqual(["latte"]);
  });

  it("refuses over-long or empty Arabic text with the same code as the English text", () => {
    const code = (offer: object) => { try { offerProductIds(offer); return null; } catch (error) { return error instanceof Error ? error.message : String(error); } };
    const english = code({ ...base, title: "x".repeat(81) });
    expect(english).toBe("invalid_offer");
    expect(code({ ...base, titleAr: "ع".repeat(81) })).toBe(english);
    expect(code({ ...base, descriptionAr: "ع".repeat(161) })).toBe(english);
    expect(code({ ...base, titleAr: "  " })).toBe(english);
    expect(code({ ...base, titleAr: 5 })).toBe(english);
  });
});

describe("guest page", () => {
  const titles = (language: "en" | "ar", extra: Record<string, unknown>) => {
    const profile = { ...(language === "ar" ? northsideDemoProfileAr : northsideDemoProfile), liveOffers: liveOffers(extra) };
    const offer = siteDataForProfile(profile, catalog).liveOffers?.offers[0];
    return { title: offer?.title, description: offer?.description, keys: Object.keys(offer ?? {}) };
  };

  it("shows the Arabic text on the Arabic page and the English text on the English page", () => {
    expect(titles("ar", AR)).toMatchObject({ title: "ثنائي الصباح", description: "لاتيه وكرواسون" });
    expect(titles("en", AR)).toMatchObject({ title: "Morning duo", description: "Latte and croissant" });
  });

  it("sends the page one text only", () => {
    expect(titles("ar", AR).keys).not.toContain("titleAr");
    expect(titles("ar", AR).keys).not.toContain("descriptionAr");
  });

  it("falls back to the page's own text when the Arabic is empty, each field on its own", () => {
    expect(titles("ar", {})).toMatchObject({ title: "Morning duo", description: "Latte and croissant" });
    expect(titles("ar", { titleAr: "ثنائي الصباح" })).toMatchObject({ title: "ثنائي الصباح", description: "Latte and croissant" });
  });

  it("shows the Arabic text on the second-language page of an English page", () => {
    const second = translatedProfile({ ...northsideDemoProfile, liveOffers: liveOffers(AR) }, "ar");
    expect(second.language).toBe("ar");
    expect(siteDataForProfile(second, catalog).liveOffers?.offers[0]).toMatchObject({ title: "ثنائي الصباح", description: "لاتيه وكرواسون" });
  });
});
