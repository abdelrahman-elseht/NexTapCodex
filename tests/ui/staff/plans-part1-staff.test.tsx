// Plans part 1, job 6: the staff app's three tiers and Pro switch (plan card, New business), the question before a change,
// the monthly price in words, and the server's two fields behind them. Excludes the Worker's plan rules (integration tests).
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { NewBusinessScreen } from "@/apps/staff/features/new-business";
import { planChange } from "@/apps/staff/features/plan-change";
import { LockedPlanCard, PlanTierForm } from "@/apps/staff/features/plan-tier";
import type { StaffMe, StaffPlanTier } from "@/apps/staff/features/staff-api";
import { StaffRightsProvider } from "@/apps/staff/features/staff-rights";
import { staffErrorWords } from "@/apps/staff/features/staff-error-words";
import { monthlyPriceEgp, monthlyPriceLabel, overviewFacts, planLabel } from "@/apps/staff/features/staff-wording";

const value = { tier: 2, pro: true, planTier: "T2", revision: 2, imageUsage: 4, imageLimit: 120 } as unknown as StaffPlanTier;
const form = (locale: "en" | "ar" = "en", branchPages = 1) => renderToStaticMarkup(<PlanTierForm value={value} businessId="biz" businessName="Nile Corner"
  livePages={1} branchPages={branchPages} locale={locale} savedText="" onSaved={() => undefined} />);

describe("staff plans: three tiers and Pro", () => {
  it("shows three tiers, the Pro switch as saved, and the price for the café's pages", () => {
    const html = form("en", 2);
    expect(html.match(/name="plan-tier"/g)).toHaveLength(3);
    expect(html).toMatch(/role="switch"[^>]*checked=""/);
    expect(html).toContain("Tier 2 Pro");
    expect(html).toContain("EGP 1,840 a month for 2 branches");
    expect(form("ar")).toContain("1,050 جنيه شهريًا");
  });

  it("greys the card for a role that may not change plans, with the current tier, Pro and price", () => {
    const html = renderToStaticMarkup(<LockedPlanCard planTier="T3" pro branchPages={1} locale="en" />);
    expect(html).toMatch(/<fieldset[^>]*disabled=""/);
    expect(html).toMatch(/role="switch"[^>]*disabled=""[^>]*checked=""|role="switch"[^>]*checked=""[^>]*disabled=""/);
    expect(html).toContain("EGP 1,400 a month for 1 branch");
  });

  it("keeps the price table of the owner's plans doc", () => {
    const prices = (pages: number) => [1, 2, 3].flatMap((tier) => [false, true].map((pro) => monthlyPriceEgp(tier, pro, pages)));
    expect(prices(1)).toEqual([350, 700, 700, 1050, 1050, 1400]);
    expect(prices(2)).toEqual([610, 1225, 1225, 1840, 1840, 2450]);
    expect(monthlyPriceEgp(1, false, 0)).toBe(350);
    expect(monthlyPriceLabel(1, false, 3, "ar")).toBe("870 جنيه شهريًا (3 فروع)");
  });

  it("asks with what Pro starts and stops", () => {
    expect(planChange({ tier: 2, pro: false }, { tier: 2, pro: true }, 1, false)).toMatchObject({
      stops: "", starts: "button presses and busy hours, AI setup assistant, all sales and order history, comparisons, advice and downloads",
    });
    expect(planChange({ tier: 2, pro: true }, { tier: 2, pro: false }, 1, false).stops).toContain("button presses");
    expect(planChange({ tier: 3, pro: true }, { tier: 2, pro: true }, 1, false).stops)
      .toBe("loyalty, staff tools, regular customers, menu times, advice that names past guests, Telegram bot, changing menu times");
    expect(planChange(null, { tier: 1, pro: true }, 0, false).starts).toBe("button presses and busy hours, AI setup assistant");
    expect(planChange({ tier: 3, pro: false }, { tier: 2, pro: false }, 1, true).stops).toContain("العملاء الدائمين");
  });

  it("creates a business on three tiers with the Pro switch off and its price", () => {
    const html = renderToStaticMarkup(<MemoryRouter><NewBusinessScreen /></MemoryRouter>);
    expect(html.match(/name="new-business-tier"/g)).toHaveLength(3);
    expect(html).toContain('role="switch"');
    expect(html).not.toMatch(/role="switch"[^>]*checked=""/);
    expect(html).toContain("EGP 350 a month");
  });

  it("greys the tiers and Pro on New business, at tier 1, for a role that may not change plans, and says who to ask", () => {
    const me = { role: "editor", capabilities: ["read", "edit", "media"], addressRequests: false } as unknown as StaffMe;
    const html = renderToStaticMarkup(<StaffRightsProvider me={me}><MemoryRouter><NewBusinessScreen /></MemoryRouter></StaffRightsProvider>);
    expect(html).toMatch(/<input(?=[^>]*role="switch")(?=[^>]*disabled="")[^>]*>/);
    const tiers = html.match(/<input[^>]*name="new-business-tier"[^>]*>/g) ?? [];
    expect(tiers).toHaveLength(3);
    for (const input of tiers) expect(input).toContain('disabled=""');
    expect(tiers.filter((input) => input.includes('checked=""')).map((input) => input.includes('value="T1"'))).toEqual([true]);
    expect(html).toContain("t choose the tier or Pro. Ask an administrator.");
  });

  it("names the plan with Pro on the overview, and words the menu limits", () => {
    const business = { businessId: "b", name: "Nile", status: "active", planTier: "T2", planPro: 1, revision: 1, updatedAt: "" };
    expect(overviewFacts({ business, pages: [] }, "en")).toContainEqual(["Plan", "Tier 2 Pro"]);
    expect(planLabel(null, 1, "en")).toBe("Not set");
    for (const code of ["plan_item_limit", "plan_choice_limit", "plan_answer_limit"]) {
      expect(staffErrorWords(code, "en"), code).toContain("Tier 3");
      expect(staffErrorWords(code, "ar"), code).toContain("الباقة 3");
    }
  });

  it("passes Pro to the server when creating, and reads it back on the overview", () => {
    expect(readFileSync("workers/phase1-foundation/src/index.ts", "utf8")).toContain("pro: body.pro === true");
    expect(readFileSync("workers/phase1-foundation/src/domain/staff-directory.ts", "utf8")).toContain("b.plan_pro AS planPro");
  });
});
