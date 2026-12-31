// Covers what the owner app says about the plan (part 1: three tiers, with Pro as its own switch) for all six plans: the
// plan page, Loyalty, Pager devices, Page presses, help topics and setup, and that no screen still names a tier 4.
// The plans come from the Worker's own table (domain/entitlements.ts). Server refusals are covered by the Worker's tests.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OwnerConflictError } from "@/apps/owner/api";
import { allows, type HelpContext } from "@/apps/owner/help/visible";
import { KeepWithinPlanView } from "@/apps/owner/keep-within-plan";
import { PressesContent } from "@/apps/owner/order-history/presses";
import { FeatureGateView, featureName, lockedTier, type PlanFeatureState } from "@/apps/owner/plan-features";
import { PlanDetails, type PlanUsage } from "@/apps/owner/plan-usage";
import { StaffPhoneConfirm, StaffSetupProblem } from "@/apps/owner/screens/counter/staff-setup";
import { say } from "@/apps/owner/screens/loyalty-parts/errors";
import { loyaltyScreen } from "@/apps/owner/screens/loyalty";
import { planOf } from "@/apps/owner/screens/setup/use-setup";
import { featureMinimumTier, getEntitlements, planHasProFeature, proFeatureNeed, proFeatures, planFeatures } from "@/workers/phase1-foundation/src/domain/entitlements";

const current = vi.hoisted(() => ({ plan: undefined as unknown }));
vi.mock("@/apps/owner/plan-features", async (original) => ({
  ...(await original<typeof import("@/apps/owner/plan-features")>()),
  usePlanFeatures: () => current.plan,
}));

const plans = ([1, 2, 3] as const).flatMap((tier) => [false, true].map((pro) => ({ tier, pro, name: `T${tier}${pro ? " Pro" : ""}` })));

/** The /plan-usage answer the Worker gives for a plan. */
function usage(tier: 1 | 2 | 3, pro: boolean): PlanUsage {
  const entitlements = getEntitlements(`T${tier}`);
  return {
    tier, pro, revision: 1, imageUsage: 3, imageLimit: entitlements.maxPageImages, itemLimit: entitlements.maxItems, entitlements,
    featureTiers: Object.fromEntries(planFeatures.map((feature) => [feature, featureMinimumTier(feature)])),
    proFeatures: Object.fromEntries(proFeatures.map((feature) => [feature, planHasProFeature(`T${tier}`, pro, feature)])),
    proFeatureTiers: Object.fromEntries(proFeatures.map((feature) => [feature, proFeatureNeed(null, true, feature)!.requiredTier])),
  };
}
/** The same plan as the screens keep it (plan-features.tsx readPlanFeatures). */
function state(tier: 1 | 2 | 3, pro: boolean): PlanFeatureState {
  const answer = usage(tier, pro);
  return { tier, pro, features: { ...answer.entitlements!.features, ...answer.proFeatures }, featureTiers: { ...answer.featureTiers, ...answer.proFeatureTiers } };
}
const oldTiers = /tier 4|الباقة ٤|الباقة 4|الفئة 4|الفئة ٤/i;

afterEach(() => { current.plan = undefined; });

describe.each(plans)("$name in the owner app", ({ tier, pro }) => {
  it.each(["en", "ar"] as const)("shows the plan page in %s", (locale) => {
    const html = renderToStaticMarkup(<PlanDetails businessId="b" locale={locale} plan={usage(tier, pro)} itemUsage={12} />);
    expect(html).toContain(locale === "en" ? `Tier ${tier} · Pro: ${pro ? "On" : "Off"}` : `الباقة ${tier} · Pro: ${pro ? "مفعّل" : "غير مفعّل"}`);
    expect(html).toContain(locale === "en" ? "Needs Pro" : "يحتاج Pro");
    expect(html).not.toMatch(oldTiers);
    if (tier === 1) expect(html).not.toContain("plan-items");
    else expect(html).toContain(`12 / ${tier === 2 ? 60 : 300}`);
    // the Telegram bot and changing menu times: tier 3 with Pro only, listed once, under "Needs Pro", and the words say which of the two is missing
    const needsPro = html.slice(html.indexOf(locale === "en" ? "Needs Pro" : "يحتاج Pro"));
    const badge = tier === 3 && pro ? (locale === "en" ? "Included" : "متاح")
      : tier === 3 ? (locale === "en" ? "Comes with Pro" : "متوفر مع Pro")
        : pro ? (locale === "en" ? "Tier 3" : "الباقة 3") : (locale === "en" ? "Tier 3 with Pro" : "الباقة 3 مع Pro");
    for (const feature of ["telegramBot", "menuTimesEdit"] as const) {
      const label = `>${featureName(feature, locale)}<`;
      expect(html.split(label), feature).toHaveLength(2);
      expect(needsPro.slice(needsPro.indexOf(label)).split("</li>")[0], feature).toContain(`>${badge}<`);
    }
  });

  it("locks Loyalty by tier alone", () => {
    const plan = state(tier, pro);
    expect(loyaltyScreen(plan)).toEqual({ cashierOnly: tier === 2, extras: tier === 3 });
    const gate = renderToStaticMarkup(<FeatureGateView plan={plan} feature="loyalty" locale="en" page="owner-loyalty" title="Loyalty stamps">screen</FeatureGateView>);
    if (tier === 3) expect(gate).toBe("screen");
    else expect(gate).toContain("Loyalty stamps: included from tier 3");
  });

  it("locks Pager devices by tier", async () => {
    current.plan = state(tier, pro);
    const { default: PagerDevices } = await import("@/apps/owner/screens/pager-devices");
    const html = renderToStaticMarkup(<MemoryRouter><PagerDevices businessId="b" pageId="p" locale="en" /></MemoryRouter>);
    expect(html.includes('data-feature="cashierRing"')).toBe(tier === 1);
    expect(html.includes('data-feature="staffExtras"')).toBe(tier === 2);
    if (tier === 1) expect(html).toContain("included from tier 2");
    if (tier === 2) expect(html).toContain("included from tier 3");
    expect(html).not.toMatch(oldTiers);
  });

  it("counts presses, shows their help and sets up by the plan", () => {
    const plan = state(tier, pro);
    expect(lockedTier(plan, "analyticsPack")).toBe(pro ? null : 1);
    const context = { plan, store: true, role: "owner", loyaltyOn: true, delivery: true } as HelpContext;
    expect(allows({ feature: "analyticsPack" }, context)).toBe(pro);
    expect(planOf(plan.features)).toMatchObject({ catalog: tier >= 2, ringing: tier >= 2, loyalty: tier === 3, staffExtras: tier === 3 });
  });
});

describe("the words about the plan", () => {
  it.each(["en", "ar"] as const)("says tap counts come with Pro in %s, never a tier", (locale) => {
    const html = renderToStaticMarkup(<PressesContent key="k" requiredTier={1} retry={() => undefined} locale={locale} />);
    expect(html).toContain(locale === "en" ? "Tap counts come with Pro" : "عدّ الضغطات متوفر مع Pro");
    expect(html).not.toMatch(/tier|الباقة [0-9١-٩]/i);
  });

  it("names tier 3 wherever more staff and loyalty are said", () => {
    for (const code of ["one_per_role_below_tier_4", "one_phone_below_tier_4", "feature_not_entitled"]) {
      expect(say(new OwnerConflictError(code), false, "top")).toContain("come with tier 3");
      expect(say(new OwnerConflictError(code), true, "top")).toContain("الباقة ٣");
    }
    const place = { businessId: "b", pageId: "p", name: "Cafe" };
    expect(renderToStaticMarkup(<StaffSetupProblem reason="one_phone_below_tier_4" place={place} locale="ar" />)).toContain("الباقة ٣");
    expect(renderToStaticMarkup(<StaffPhoneConfirm place={place} ar busy={false} onConfirm={() => undefined} />)).toContain("الباقة ٣");
    const staff = { over: true, counterPhones: [], cashiers: [{ id: "a", label: "A", createdAt: "2026-12-01T00:00:00Z" }, { id: "b", label: "B", createdAt: "2026-12-01T00:00:00Z" }], managers: [], devices: [] };
    expect(renderToStaticMarkup(<KeepWithinPlanView staff={staff} locale="ar" busy={false} error={null} onConfirm={() => undefined} />)).toContain("الباقة ٣");
  });

  it("has no tier 4 left in anything the owner app says", () => {
    const sources = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? sources(join(folder, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(folder, entry.name)] : []);
    // comments may tell history; only code lines are words an owner can see
    const said = sources("apps/owner").flatMap((path) => readFileSync(path, "utf8").split("\n")
      .filter((line) => !/^\s*(\/\/|\/\*|\*|\{\/\*)/.test(line) && oldTiers.test(line.replace(/\s\/\/.*$/, "")))
      .map((line) => `${path}: ${line.trim()}`));
    expect(said).toEqual([]);
  });
});
