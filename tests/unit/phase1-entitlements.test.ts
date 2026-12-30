import { describe, expect, it } from "vitest";
import { featureMinimumTier, getEntitlements, planFeatures, planHasProFeature, proFeatureNeed, requireFeature, tierHasFeature } from "../../workers/phase1-foundation/src/domain/entitlements";

describe("business plan entitlements", () => {
  it.each([
    ["T1", false, 35], ["T2", true, 120], ["T3", true, null],
  ] as const)("maps %s to its catalog and page image entitlements", (tier, catalog, maxPageImages) => {
    expect(getEntitlements(tier)).toMatchObject({
      planTier: tier, catalog, cart: catalog, maxPageImages,
    });
  });

  it.each([
    ["T1", []],
    ["T2", ["catalog", "cart", "offers", "groupOrders", "waiterScan", "cashierRing"]],
    ["T3", [...planFeatures]],
  ] as const)("gives %s exactly its tier plan features", (tier, expected) => {
    const features = getEntitlements(tier).features;
    expect(planFeatures.filter((feature) => features[feature])).toEqual(expected);
  });

  it("refuses a feature the tier lacks with the tier it needs", () => {
    expect(() => requireFeature("T1", "cashierRing")).toThrowError(expect.objectContaining({
      code: "feature_not_entitled", status: 403, details: { feature: "cashierRing", requiredTier: 2 } }));
    expect(() => requireFeature("T2", "loyalty")).toThrowError(expect.objectContaining({ details: { feature: "loyalty", requiredTier: 3 } }));
    expect(() => requireFeature(null, "waiterScan")).toThrowError(expect.objectContaining({ code: "feature_not_entitled" }));
    expect(() => requireFeature("T3", "staffExtras")).not.toThrow();
    expect(tierHasFeature("T2", "waiterScan")).toBe(true);
    expect(tierHasFeature("synthetic-test", "cart")).toBe(false);
    expect(featureMinimumTier("cashierRing")).toBe(2);
    expect(proFeatureNeed("T1", false, "analyticsPack")).toEqual({ requiredTier: 1, requiredPro: true });
    expect(proFeatureNeed("T1", false, "aiOnboarding")).toEqual({ requiredTier: 1, requiredPro: true });
    expect(planHasProFeature("T2", false, "aiOnboarding")).toBe(false);
    expect(planHasProFeature("T2", true, "aiOnboarding")).toBe(true);
  });

  it("rejects missing and non-product tiers", () => {
    expect(() => getEntitlements(null)).toThrowError(expect.objectContaining({ code: "image_plan_unconfigured" }));
    expect(() => getEntitlements("synthetic-test")).toThrowError(expect.objectContaining({ code: "image_plan_unconfigured" }));
  });
});
