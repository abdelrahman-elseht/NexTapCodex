import { describe, expect, it } from "vitest";
import { validateCatalogInputForLanguage } from "../../workers/phase1-foundation/src/domain/catalog-validation";
import type { CatalogProductInput } from "../../workers/phase1-foundation/src/domain/catalog";
import { validatePublishableProfile, validateProfileRatings } from "../../workers/phase1-foundation/src/domain/profile-validation";
import { validateCompressedImage } from "../../workers/phase1-foundation/src/domain/image-processing";
import { localizedText } from "../../workers/phase1-foundation/src/domain/localized-text";
import { effectiveOrderModes, presetOrderModes, validateOrderModes, type BusinessTypePreset } from "../../workers/phase1-foundation/src/domain/profile-presentation";
import { DomainError } from "../../workers/phase1-foundation/src/domain/errors";

function product(title: Record<string, string>, description?: Partial<Record<"en" | "ar", string>>): CatalogProductInput {
  return { id: "p1", productCode: "P1", title, ...(description ? { description } : {}), options: [], priceMinor: 100, visible: true, priceVisible: true };
}

function expectDomainError(action: () => unknown, code: string) {
  try { action(); } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe(code);
    return;
  }
  throw new Error(`expected ${code}`);
}

describe("page-language titles and descriptions", () => {
  it("requires only the page's own language on a single-language page", () => {
    expect(() => validateCatalogInputForLanguage({ products: [product({ en: "Tea" })] }, "en")).not.toThrow();
    expect(() => validateCatalogInputForLanguage({ products: [product({ ar: "شاي" })] }, "ar")).not.toThrow();
    expectDomainError(() => validateCatalogInputForLanguage({ products: [product({ ar: "شاي" })] }, "en"), "invalid_catalog_localized_text");
    expectDomainError(() => validateCatalogInputForLanguage({ products: [product({ en: "Tea" }, { ar: "" })] }, "en"), "invalid_catalog_description");
  });

  it("keeps requiring both languages' values that a bilingual page provides", () => {
    expect(() => validateCatalogInputForLanguage({ products: [product({ en: "Tea", ar: "شاي" }, { en: "Hot", ar: "ساخن" })] }, "en")).not.toThrow();
    expectDomainError(() => validateCatalogInputForLanguage({ products: [product({ en: "Tea", ar: " " })] }, "en"), "invalid_catalog_localized_text");
  });

  it("falls back to the primary language when the viewer's language is missing", () => {
    expect(localizedText({ en: "Tea" }, "ar", "en")).toBe("Tea");
    expect(localizedText({ en: "Tea", ar: "شاي" }, "ar", "en")).toBe("شاي");
    expect(localizedText({ ar: "شاي" }, "en", "ar")).toBe("شاي");
    expect(localizedText(undefined, "en", "en")).toBe("");
  });
});

describe("publish-time profile completeness", () => {
  it("reports the sections that block publishing and accepts a name with one contact route", () => {
    expectDomainError(() => validatePublishableProfile({}), "profile_view_invalid");
    try { validatePublishableProfile({ contact: {} }); } catch (error) {
      expect((error as DomainError).details).toEqual({ missing: ["profile-hero", "contact-actions"] });
    }
    try { validatePublishableProfile({ businessName: "Cafe" }); } catch (error) {
      expect((error as DomainError).details).toEqual({ missing: ["contact-actions"] });
    }
    try { validatePublishableProfile({ contact: { whatsapp: "https://wa.me/201000000000" } }); } catch (error) {
      expect((error as DomainError).details).toEqual({ missing: ["profile-hero"] });
    }
    expect(() => validatePublishableProfile({ businessName: "Cafe", contact: { phone: "+201000000000" } })).not.toThrow();
  });
});

describe("rating format", () => {
  it("accepts one decimal place and rejects more precision or a value above five", () => {
    expect(() => validateProfileRatings({ rating: "4.9", testimonials: [{ rating: "5" }] })).not.toThrow();
    expectDomainError(() => validateProfileRatings({ rating: "4.95" }), "invalid_profile_rating");
    expectDomainError(() => validateProfileRatings({ rating: "5.5" }), "invalid_profile_rating");
  });
});

describe("photo uploads", () => {
  it("rejects SVG with a distinct unsupported type code, not a size error", async () => {
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    await expect(validateCompressedImage({ bytes: svg, declaredContentType: "image/svg+xml" })).rejects.toMatchObject({ code: "unsupported_image_type", status: 415 });
  });
});

describe("order types", () => {
  const restaurant: Pick<BusinessTypePreset, "fulfilmentModes"> = { fulfilmentModes: ["dine_in", "pickup", "delivery"] };
  const clothing: Pick<BusinessTypePreset, "fulfilmentModes"> = { fulfilmentModes: ["pickup", "delivery"] };

  it("maps preset fulfilment names to order-type ids", () => {
    expect(presetOrderModes(restaurant)).toEqual(["onsite", "pickup", "delivery"]);
    expect(presetOrderModes(clothing)).toEqual(["pickup", "delivery"]);
  });

  it("accepts a non-empty preset subset and returns it in preset order", () => {
    expect(validateOrderModes(["delivery", "onsite"], restaurant)).toEqual(["onsite", "delivery"]);
    expectDomainError(() => validateOrderModes(["onsite"], clothing), "invalid_order_modes");
    expectDomainError(() => validateOrderModes([], restaurant), "invalid_order_modes");
    expectDomainError(() => validateOrderModes(["pickup", "pickup"], restaurant), "invalid_order_modes");
    expectDomainError(() => validateOrderModes(["pickup"], { fulfilmentModes: [] }), "order_modes_unavailable");
  });

  it("offers the full preset when no selection is stored and the stored subset otherwise", () => {
    expect(effectiveOrderModes(restaurant, undefined)).toEqual(["onsite", "pickup", "delivery"]);
    expect(effectiveOrderModes(restaurant, ["pickup"])).toEqual(["pickup"]);
  });
});
