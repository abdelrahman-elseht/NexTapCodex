import { describe, expect, it } from "vitest";
import { getEntitlements } from "../../workers/phase1-foundation/src/domain/entitlements";

describe("business plan entitlements", () => {
  it.each([
    ["T1", false, 35], ["T2", true, 85], ["T3", true, 135], ["T4", true, null],
  ] as const)("maps %s to its catalog and page image entitlements", (tier, catalog, maxPageImages) => {
    expect(getEntitlements(tier)).toMatchObject({
      planTier: tier, catalog, cart: catalog, canChoosePalette: tier === "T3" || tier === "T4", maxPageImages,
    });
  });

  it("rejects missing and non-product tiers", () => {
    expect(() => getEntitlements(null)).toThrowError(expect.objectContaining({ code: "image_plan_unconfigured" }));
    expect(() => getEntitlements("synthetic-test")).toThrowError(expect.objectContaining({ code: "image_plan_unconfigured" }));
  });
});
