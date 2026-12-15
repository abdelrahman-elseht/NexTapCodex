// Covers the owner app's tier locks: every feature locked below its tier and open from it, the same tiers as the Worker,
// what FeatureGate shows while the plan loads, below the tier and at it, and that the menu and loyalty screens sit behind
// their gates. Excludes the plan read and FeatureLock text (tests/unit/owner-plan-features.test.ts) and the Worker's own
// refusals (integration suites, owner-catalog for the palette).
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  defaultFeatureTiers, FeatureGate, FeatureGateView, forgetPlanFeatures, lockedTier, type PlanFeature, type PlanFeatureState,
} from "@/apps/owner/plan-features";
import { featureMinimumTier, planFeatures } from "@/workers/phase1-foundation/src/domain/entitlements";

const request = vi.hoisted(() => ({ fn: vi.fn<(path: string) => Promise<unknown>>() }));
vi.mock("@/apps/owner/api", async (original) => ({
  ...(await original<typeof import("@/apps/owner/api")>()),
  ownerRequest: (path: string) => request.fn(path),
}));

const order: PlanFeature[] = ["catalog", "cart", "offers", "groupOrders", "waiterScan", "cashierRing", "analyticsPack", "palette", "loyalty", "staffExtras"];
function planAt(tier: number): PlanFeatureState {
  const features = Object.fromEntries(order.map((feature) => [feature, defaultFeatureTiers[feature] <= tier]));
  return { tier, features, featureTiers: { ...defaultFeatureTiers } };
}

const gate = (plan: PlanFeatureState | null | undefined, feature: PlanFeature, locale: "en" | "ar" = "en") =>
  renderToStaticMarkup(<FeatureGateView plan={plan} feature={feature} locale={locale} page="owner-x" title="Screen title"><p>screen body</p></FeatureGateView>);

afterEach(() => { forgetPlanFeatures(); request.fn.mockReset(); });

describe("lockedTier", () => {
  it("knows the same features and starting tiers as the Worker", () => {
    expect([...planFeatures].sort()).toEqual([...order].sort());
    for (const feature of planFeatures) expect(defaultFeatureTiers[feature], feature).toBe(featureMinimumTier(feature));
  });

  it("locks each feature below its tier and opens it from that tier up (T1 35 imgs ... T4 all)", () => {
    for (const tier of [1, 2, 3, 4]) {
      for (const feature of order) {
        const need = defaultFeatureTiers[feature];
        expect(lockedTier(planAt(tier), feature), `${feature} on T${tier}`).toBe(tier >= need ? null : need);
      }
    }
  });

  it("uses the Worker's tier when it lists one, and the default when it does not", () => {
    expect(lockedTier({ tier: 1, features: { loyalty: false }, featureTiers: { loyalty: 3 } }, "loyalty")).toBe(3);
    expect(lockedTier({ tier: 1, features: { loyalty: false }, featureTiers: {} }, "loyalty")).toBe(4);
  });
});

describe("FeatureGate", () => {
  it("shows the title and Loading while the plan is read, not the screen", () => {
    const markup = gate(undefined, "catalog");
    expect(markup).toContain("Screen title");
    expect(markup).toContain("Loading…");
    expect(markup).not.toContain("screen body");
    expect(markup).not.toContain("owner-feature-locked");
    expect(gate(undefined, "catalog", "ar")).toContain("جارٍ التحميل…");
  });

  it("shows the menu lock on tier 1 and the menu from tier 2", () => {
    const locked = gate(planAt(1), "catalog");
    expect(locked).toContain('data-feature="catalog"');
    expect(locked).toContain("The menu: included from tier 2");
    expect(locked).not.toContain("screen body");
    expect(gate(planAt(2), "catalog")).toBe("<p>screen body</p>");
  });

  it("shows the loyalty lock on tiers 1 to 3 and loyalty on tier 4, in both languages", () => {
    for (const tier of [1, 2, 3]) {
      expect(gate(planAt(tier), "loyalty")).toContain("Loyalty stamps: included from tier 4");
      expect(gate(planAt(tier), "loyalty")).not.toContain("screen body");
    }
    expect(gate(planAt(3), "loyalty", "ar")).toContain("أختام الولاء: متوفر في الباقة 4 فأعلى");
    expect(gate(planAt(4), "loyalty")).toBe("<p>screen body</p>");
  });

  it("shows the screen when the plan could not be read, leaving the refusal to the Worker", () => {
    expect(gate(null, "loyalty")).toBe("<p>screen body</p>");
  });

  it("starts in Loading on first paint with the real plan hook", () => {
    request.fn.mockResolvedValue({ tier: 4, entitlements: { features: { loyalty: true } } });
    const markup = renderToStaticMarkup(<FeatureGate businessId="biz" feature="loyalty" locale="en" page="owner-loyalty" title="Loyalty stamps"><p>screen body</p></FeatureGate>);
    expect(markup).toContain("Loading…");
    expect(markup).not.toContain("screen body");
  });
});

describe("screens behind a gate", () => {
  it("puts the menu behind the catalog gate and loyalty behind the loyalty gate", () => {
    expect(readFileSync("apps/owner/screens/catalog/index.tsx", "utf8")).toMatch(/<FeatureGate[^>]*feature="catalog"/);
    expect(readFileSync("apps/owner/screens/loyalty.tsx", "utf8")).toMatch(/<FeatureGate[^>]*feature="loyalty"/);
  });
});
