import { describe, expect, it } from "vitest";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import type { SetupPlan } from "@/apps/owner/screens/setup/flow";
import { guestViewer } from "@/apps/owner/screens/setup/page-preview";
import { aboutShownIn } from "@/apps/owner/screens/setup/screens/place-about";
import { reviewWith, starsOf } from "@/apps/owner/screens/setup/screens/place-reviews";
import { screenHolding } from "@/apps/owner/screens/setup/screens/ready-arrange";
import { previewPageHtml, type PreviewContext } from "@/workers/phase1-foundation/src/domain/preview-page";

const plan = (patch: Partial<SetupPlan> = {}): SetupPlan => ({ catalog: false, cart: false, offers: false, loyalty: false, ringing: false, staffExtras: false, waiterScan: false, menuTimes: false, ...patch });

describe("new setup: what customers say", () => {
  it("saves what was typed, without stray spaces", () => {
    expect(reviewWith(undefined, { rating: 4, quote: " Great coffee. ", author: " Sara H. " })).toEqual({ rating: "4", quote: "Great coffee.", author: "Sara H." });
  });

  it("keeps what the window does not show: the note, the translation and tenths of a star", () => {
    const before = { rating: "4.6", quote: "Old", author: "Karim A.", note: "Regular since 2023", i18n: { ar: { quote: "قديم" } } };
    expect(starsOf(before)).toBe(5);
    expect(reviewWith(before, { rating: 5, quote: "New", author: "Karim A." })).toEqual({ ...before, quote: "New" });
    expect(reviewWith(before, { rating: 3, quote: "Old", author: "Karim A." }).rating).toBe("3");
  });
});

describe("new setup: Change on a part of the finished page", () => {
  it("opens the screen that holds the part", () => {
    expect(screenHolding("about", plan())).toBe("place");
    expect(screenHolding("opening-hours", plan())).toBe("hours");
  });

  it("opens nothing for a part the plan has no screen for, or one with its own window", () => {
    expect(screenHolding("catalog-products", plan())).toBeNull();
    expect(screenHolding("catalog-products", plan({ catalog: true }))).toBe("prices");
    expect(screenHolding("update", plan())).toBeNull();
  });
});

describe("new setup: the page in Move or hide parts", () => {
  const content = { language: "en", direction: "ltr", businessName: "Morning Bun", i18n: { ar: { businessName: "مورنينج بن" } } } as never;
  const facts = { pageId: "p1", templateId: "profile-default", language: "en", planTier: "tier3", planPro: true, presetId: null, brand: { paletteId: "default", logoAssetId: null, coverAssetId: null, siteTemplateId: null },
    classicPalette: null, wifiFields: [], loyalty: null, catalogEnabled: false, catalog: null, media: {}, basePath: "/owner/businesses/b1/pages/p1" } as PreviewContext;
  const editing = (viewer: string | null) => previewPageHtml(content, facts, { customer: false, asGuests: true, viewer })!;

  it("is in the setup's language", () => {
    expect(editing("ar")).toContain('<html lang="ar"');
    expect(editing("ar")).toContain("مورنينج بن");
    expect(editing("en")).toContain('<html lang="en"');
  });

  it("leaves the page editor in the page's own language", () => {
    expect(editing(null)).toContain('<html lang="en"');
  });
});

describe("new setup: an Arabic setup on a page guests read in English", () => {
  const english = normalizeProfileModel({ language: "en", businessName: "Morning Bun", about: { body: "We bake every morning." } }, "ltr");
  const both = { ...english, languageSwitch: true };

  it("draws the page in the language guests read, where its words are", () => {
    expect(guestViewer(english, "ar")).toBe("en");
    expect(aboutShownIn(english, "ar")).toBe("en");
  });

  it("draws it in the setup's language once guests can read that", () => {
    expect(guestViewer(both, "ar")).toBe("ar");
    expect(aboutShownIn(both, "ar")).toBe("en");
    expect(aboutShownIn({ ...both, about: { ...both.about, i18n: { ar: { body: "نخبز كل صباح." } } } as typeof both.about }, "ar")).toBe("ar");
  });
});
