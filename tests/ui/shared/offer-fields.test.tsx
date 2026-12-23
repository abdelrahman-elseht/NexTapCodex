import { describe, expect, it } from "vitest";
import { validateOfferDraft } from "@/apps/shared/offer-fields";

const valid = { productIds: ["latte"], discount: { type: "percent" as const, value: 20 } };

describe("offer draft validation", () => {
  it("accepts a percent offer and a fixed offer in minor units", () => {
    expect(validateOfferDraft(valid)).toEqual([]);
    expect(validateOfferDraft({ productIds: ["latte", "bun"], discount: { type: "fixed", value: 1550 }, badge: "hot" })).toEqual([]);
  });

  it("requires at least one unique product and at most 50", () => {
    expect(validateOfferDraft({ ...valid, productIds: [] })).toEqual(["products_required"]);
    expect(validateOfferDraft({ ...valid, productIds: ["latte", "latte"] })).toEqual(["products_invalid"]);
    expect(validateOfferDraft({ ...valid, productIds: Array.from({ length: 51 }, (_, index) => `p${index}`) })).toEqual(["products_limit"]);
  });

  it("keeps percent between 1 and 90 and fixed amounts positive whole minor units", () => {
    expect(validateOfferDraft({ ...valid, discount: { type: "percent", value: 0 } })).toEqual(["discount_value"]);
    expect(validateOfferDraft({ ...valid, discount: { type: "percent", value: 91 } })).toEqual(["discount_value"]);
    expect(validateOfferDraft({ ...valid, discount: { type: "fixed", value: 0 } })).toEqual(["discount_value"]);
    expect(validateOfferDraft({ ...valid, discount: { type: "fixed", value: 10.5 } })).toEqual(["discount_value"]);
  });

  it("rejects a missing draft or discount type", () => {
    expect(validateOfferDraft(undefined)).toEqual(["products_required", "discount_type", "discount_value"]);
    expect(validateOfferDraft({ productIds: ["latte"] })).toEqual(["discount_type"]);
  });
});
