// The number of tables opens with the pager on tier 3; splitting tables between waiters stays tier 4 (owner, Dec 24).
// The server side is in tests/integration/phase1-pager-subscriptions.test.ts and phase1-pager-submit.test.ts.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import PagerDevices from "@/apps/owner/screens/pager-devices";
import { DeviceSection } from "@/apps/owner/screens/pager-sections";
import { defaultFeatureTiers, type PlanFeature, type PlanFeatureState } from "@/apps/owner/plan-features";
import { cashierDocs, tableDoc } from "@/apps/owner/help/topics/docs-cashiers";
import { visibleDocs, type HelpContext } from "@/apps/owner/help/visible";

const current = vi.hoisted(() => ({ plan: undefined as unknown }));
vi.mock("@/apps/owner/plan-features", async (original) => ({
  ...await original<typeof import("@/apps/owner/plan-features")>(),
  usePlanFeatures: () => current.plan,
}));
vi.mock("@/apps/owner/table-orders", () => ({ useTakesTableOrders: () => true }));

const plan = (tier: number): PlanFeatureState => ({ tier, featureTiers: defaultFeatureTiers,
  features: Object.fromEntries((Object.keys(defaultFeatureTiers) as PlanFeature[]).map((feature) => [feature, tier >= defaultFeatureTiers[feature]])) });
const screen = (tier: number) => {
  current.plan = plan(tier);
  return renderToStaticMarkup(<MemoryRouter><PagerDevices businessId="biz" pageId="page" locale="en" /></MemoryRouter>);
};

describe("number of tables and the plan", () => {
  it("is locked on tier 2 with the tier 3 note, and open from tier 3", () => {
    expect(screen(2)).not.toContain('id="pager-table-count"');
    expect(screen(2)).not.toContain('data-feature="staffExtras"');
    for (const tier of [3, 4]) expect(screen(tier)).toContain('id="pager-table-count"');
  });

  it("shows no saved waiter section on a phone when the plan has no sections", () => {
    const device = { id: "d1", label: "Front", tables: "1-3", createdAt: "2026-12-15T00:00:00Z", thisDevice: false } as Parameters<typeof DeviceSection>[0]["device"];
    const row = (sections: boolean) => renderToStaticMarkup(<DeviceSection locale="en" device={device} index={0} tableCount={10} busy={false} sections={sections} onSave={async () => true} />);
    expect(row(false)).toContain("All tables");
    expect(row(false)).not.toContain("1, 3");
    expect(row(false)).not.toContain("Tables 1-3");
    expect(row(true)).toContain("Tables 1-3");
  });

  it("gives tier 3 the table-count help and keeps waiter tables for tier 4", () => {
    const seen = (tier: number) => visibleDocs([tableDoc, ...cashierDocs],
      { plan: plan(tier), store: true, role: "owner", loyaltyOn: false, delivery: false } as HelpContext).map((doc) => doc.id);
    expect(seen(2)).not.toContain("table-count");
    expect(seen(3)).toContain("table-count");
    expect(seen(3)).not.toContain("waiter-tables");
    expect(seen(4)).toEqual(expect.arrayContaining(["table-count", "waiter-tables"]));
  });
});
