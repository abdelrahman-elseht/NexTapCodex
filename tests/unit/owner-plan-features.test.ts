import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { ownerRequest } = vi.hoisted(() => ({ ownerRequest: vi.fn() }));
vi.mock("@/apps/owner/api", () => ({ ownerRequest, ownerBusinessPath: (business: string, suffix: string) => `/owner/businesses/${business}${suffix}` }));
import { FeatureLock, forgetPlanFeatures, lockedTier, readPlanFeatures, type PlanFeatureState } from "@/apps/owner/plan-features";
import { ownerErrorText } from "@/apps/owner/error-text";

const tier3: PlanFeatureState = {
  tier: 3,
  features: { catalog: true, cart: true, offers: true, groupOrders: true, waiterScan: true, cashierRing: true, analyticsPack: true, palette: true, loyalty: false, staffExtras: false },
  featureTiers: { catalog: 2, cart: 2, offers: 2, groupOrders: 2, waiterScan: 2, cashierRing: 3, analyticsPack: 3, palette: 3, loyalty: 4, staffExtras: 4 },
};

afterEach(() => { vi.resetAllMocks(); forgetPlanFeatures(); });

describe("owner app plan features", () => {
  it("names the tier a missing feature needs and locks nothing it cannot read", () => {
    expect(lockedTier(tier3, "loyalty")).toBe(4);
    expect(lockedTier(tier3, "staffExtras")).toBe(4);
    expect(lockedTier(tier3, "cashierRing")).toBeNull();
    expect(lockedTier({ tier: null, features: {}, featureTiers: {} }, "catalog")).toBe(2);
    expect(lockedTier({ tier: 2, features: {}, featureTiers: {} }, "loyalty")).toBeNull();
    expect(lockedTier(null, "loyalty")).toBeNull();
    expect(lockedTier(undefined, "loyalty")).toBeNull();
  });

  it("reads /plan-usage once per business and reads again after a failed read", async () => {
    ownerRequest.mockResolvedValueOnce({ tier: 3, entitlements: { features: tier3.features }, featureTiers: tier3.featureTiers });
    const first = await readPlanFeatures("biz-1");
    expect(first).toEqual(tier3);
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
    const english = renderToStaticMarkup(createElement(FeatureLock, { feature: "loyalty", tier: 4, locale: "en" }));
    expect(english).toContain('data-feature="loyalty"');
    expect(english).toContain("Loyalty stamps: included from tier 4");
    expect(english).toContain("Ask NexTap to change your plan.");
    const arabic = renderToStaticMarkup(createElement(FeatureLock, { feature: "cashierRing", tier: 3, locale: "ar" }));
    expect(arabic).toContain("متوفر في الباقة 3 فأعلى");
    expect(ownerErrorText("feature_not_entitled", "", "en")).toBe("Your plan doesn't include this. Ask NexTap to change your plan.");
  });
});
