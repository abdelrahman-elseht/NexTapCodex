// Covers the staff plan card after a tier change (Dec 15 test pass): the saved message survives the card's reload, and the
// Overview "Business status" card is told to read the new tier. Excludes the Worker side (tests/e2e/staff-plan-tier.spec.ts).
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { becomeAllDay, planChange } from "@/apps/staff/features/plan-change";
import { PlanTierForm } from "@/apps/staff/features/plan-tier";
import type { StaffPlanTier } from "@/apps/staff/features/staff-api";

const value = { tier: 2, pro: false, planTier: "T2", revision: 2, imageUsage: 4, imageLimit: 120 } as unknown as StaffPlanTier;

describe("staff plan card", () => {
  it("keeps the saved message after the form reloads with the new tier", () => {
    const html = renderToStaticMarkup(<PlanTierForm value={value} businessId="biz" businessName="Nile Corner" livePages={2} branchPages={2} locale="en" savedText="Plan updated. 1 of 1 live pages republished." onSaved={() => undefined} />);
    expect(html).toContain("Plan updated. 1 of 1 live pages republished.");
    expect(html).toContain("Tier 2");
  });

  it("says what stops and starts before a change, and never the colours, which every tier keeps", () => {
    const plain = (tier: number) => ({ tier, pro: false });
    expect(planChange(plain(3), plain(2), 2, false)).toEqual({ pages: "2 live pages change now.", stops: "loyalty, staff tools, regular customers, menu times", starts: "", photos: "Photos per page: 120 (now no limit)" });
    expect(planChange(plain(2), plain(3), 1, false)).toEqual({ pages: "1 live page changes now.", stops: "", starts: "loyalty, staff tools, regular customers, menu times", photos: "Photos per page: no limit (now 120)" });
    expect(planChange(null, plain(1), 0, false)).toEqual({ pages: "No page is open to customers yet.", stops: "", starts: "", photos: "Photos per page: 35" });
  });

  it("names the sections that become all day before a move below tier 3, and nothing else", () => {
    const sections = [{ page: "Main", title: { en: "Breakfast", ar: "الفطور" } }, { page: "Main", title: { ar: "الغداء" } }];
    expect(becomeAllDay(sections, 2, false)).toBe("Breakfast, الغداء");
    expect(becomeAllDay(sections, 2, true)).toBe("الفطور، الغداء");
    expect(becomeAllDay([...sections, { page: "Maadi", title: { en: "Iftar" } }], 1, false)).toBe("Breakfast (Main), الغداء (Main), Iftar (Maadi)");
    expect([becomeAllDay(sections, 3, false), becomeAllDay(undefined, 2, false)]).toEqual(["", ""]);
  });

  it("refreshes the business status card after a tier change", () => {
    expect(readFileSync("apps/staff/features/screens/business-settings.tsx", "utf8")).toContain("onChanged={reloadOverview}");
    expect(readFileSync("apps/staff/features/plan-tier.tsx", "utf8")).toContain("onChanged?.()");
  });
});
