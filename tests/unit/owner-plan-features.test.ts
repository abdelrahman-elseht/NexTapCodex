import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { ownerRequest } = vi.hoisted(() => ({ ownerRequest: vi.fn() }));
vi.mock("@/apps/owner/api", () => ({ ownerRequest, ownerBusinessPath: (business: string, suffix: string) => `/owner/businesses/${business}${suffix}` }));
import { FeatureLock, forgetPlanFeatures, lockedTier, readPlanFeatures, type PlanFeatureState } from "@/apps/owner/plan-features";
import { ownerErrorText } from "@/apps/owner/error-text";

const tier2: PlanFeatureState = {
  tier: 2,
  features: { catalog: true, cart: true, offers: true, groupOrders: true, waiterScan: true, cashierRing: true, analyticsPack: true, loyalty: false, staffExtras: false },
  featureTiers: { catalog: 2, cart: 2, offers: 2, groupOrders: 2, waiterScan: 2, cashierRing: 2, analyticsPack: 1, loyalty: 3, staffExtras: 3 },
};

afterEach(() => { vi.resetAllMocks(); forgetPlanFeatures(); });

describe("owner app plan features", () => {
  it("names the tier a missing feature needs and locks nothing it cannot read", () => {
    expect(lockedTier(tier2, "loyalty")).toBe(3);
    expect(lockedTier(tier2, "staffExtras")).toBe(3);
    expect(lockedTier(tier2, "cashierRing")).toBeNull();
    expect(lockedTier({ tier: null, features: {}, featureTiers: {} }, "catalog")).toBe(2);
    expect(lockedTier({ tier: 2, features: {}, featureTiers: {} }, "loyalty")).toBeNull();
    expect(lockedTier(null, "loyalty")).toBeNull();
    expect(lockedTier(undefined, "loyalty")).toBeNull();
  });

  it("reads /plan-usage once per business and reads again after a failed read", async () => {
    ownerRequest.mockResolvedValueOnce({ tier: 2, entitlements: { features: tier2.features }, featureTiers: tier2.featureTiers });
    const first = await readPlanFeatures("biz-1");
    expect(first).toEqual(tier2);
    expect(await readPlanFeatures("biz-1")).toBe(first);
    expect(ownerRequest).toHaveBeenCalledTimes(1);
    expect(ownerRequest).toHaveBeenCalledWith("/owner/businesses/biz-1/plan-usage");

    ownerRequest.mockRejectedValueOnce(new Error("offline"));
    expect(await readPlanFeatures("biz-2")).toBeNull();
    ownerRequest.mockResolvedValueOnce({ tier: null, entitlements: null });
    expect(await readPlanFeatures("biz-2")).toEqual({ tier: null, features: {}, featureTiers: {} });
    expect(ownerRequest).toHaveBeenCalledTimes(3);
  });

  it("says which tier includes a locked feature, in English and Arabic", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const english = renderToStaticMarkup(createElement(FeatureLock, { feature: "loyalty", tier: 3, locale: "en" }));
    expect(english).toContain('data-feature="loyalty"');
    expect(english).toContain("Loyalty stamps: included from tier 3");
    expect(english).toContain("Ask NexTap to change your plan.");
    const arabic = renderToStaticMarkup(createElement(FeatureLock, { feature: "cashierRing", tier: 2, locale: "ar" }));
    expect(arabic).toContain("متوفر في الباقة 2 فأعلى");
    expect(ownerErrorText("feature_not_entitled", "", "en")).toBe("Your plan doesn't include this. Ask NexTap to change your plan.");
  });
});
