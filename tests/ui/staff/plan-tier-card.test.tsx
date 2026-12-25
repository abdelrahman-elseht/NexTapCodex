// Covers the staff plan card after a tier change (Dec 15 test pass): the saved message survives the card's reload, and the
// Overview "Business status" card is told to read the new tier. Excludes the Worker side (tests/e2e/staff-plan-tier.spec.ts).
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { planChange } from "@/apps/staff/features/plan-change";
import { PlanTierForm } from "@/apps/staff/features/plan-tier";
import type { StaffPlanTier } from "@/apps/staff/features/staff-api";

const value = { tier: 3, planTier: "T3", revision: 2, imageUsage: 4, imageLimit: 135 } as unknown as StaffPlanTier;

describe("staff plan card", () => {
  it("keeps the saved message after the form reloads with the new tier", () => {
    const html = renderToStaticMarkup(<PlanTierForm value={value} businessId="biz" businessName="Nile Corner" livePages={2} locale="en" savedText="Plan updated. 1 of 1 live pages republished." onSaved={() => undefined} />);
    expect(html).toContain("Plan updated. 1 of 1 live pages republished.");
    expect(html).toContain("Tier 3");
  });

  it("says what stops and starts before a change, and never the colours, which every tier keeps", () => {
    expect(planChange(3, 2, 2, false)).toEqual({ pages: "2 live pages change now.", stops: "cashier ring, analytics, photo setup helper", starts: "", photos: "Photos per page: 65 (now 135)" });
    expect(planChange(3, 4, 1, false)).toEqual({ pages: "1 live page changes now.", stops: "", starts: "loyalty, staff tools", photos: "Photos per page: no limit (now 135)" });
    expect(planChange(null, 1, 0, false)).toEqual({ pages: "No page is open to customers yet.", stops: "", starts: "", photos: "Photos per page: 35" });
  });

  it("refreshes the business status card after a tier change", () => {
    expect(readFileSync("apps/staff/features/screens/business-settings.tsx", "utf8")).toContain("onChanged={reloadOverview}");
    expect(readFileSync("apps/staff/features/plan-tier.tsx", "utf8")).toContain("onChanged?.()");
  });
});
