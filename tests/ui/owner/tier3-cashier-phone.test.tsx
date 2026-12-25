// Covers the owner app's tier 3 cashier phone (owner, Dec 16, job 7 call 7): which part of the Loyalty screen each tier gets,
// the tier list wording, and that the cashier screen and the tier 3 screen leave stamps out. Server rules: phase1-loyalty-counter.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { loyaltyScreen } from "@/apps/owner/screens/loyalty";
import { defaultFeatureTiers, featureName, FeatureLock, type PlanFeature, type PlanFeatureState } from "@/apps/owner/plan-features";
import { StaffPhoneConfirm } from "@/apps/owner/screens/counter/staff-setup";

const all: PlanFeature[] = ["catalog", "cart", "offers", "groupOrders", "waiterScan", "cashierRing", "analyticsPack", "loyalty", "staffExtras"];
const plan = (tier: number): PlanFeatureState => ({ tier, featureTiers: defaultFeatureTiers,
  features: Object.fromEntries(all.map((feature) => [feature, tier >= defaultFeatureTiers[feature]])) });

describe("tier 3 cashier phone in the owner app", () => {
  it("gives tier 3 only the cashier part, tier 4 the whole screen with tables, and tier 2 the lock", () => {
    expect(loyaltyScreen(plan(3))).toEqual({ cashierOnly: true, extras: false });
    expect(loyaltyScreen(plan(4))).toEqual({ cashierOnly: false, extras: true });
    // tier 2 falls to the loyalty gate (locked); a plan not read yet or not read at all also goes to the gate
    expect(loyaltyScreen(plan(2))).toEqual({ cashierOnly: false, extras: false });
    expect(loyaltyScreen(undefined).cashierOnly).toBe(false);
    expect(loyaltyScreen(null)).toEqual({ cashierOnly: false, extras: true });
  });

  it("names one cashier phone with a PIN at tier 3 and more staff at tier 4 in the tier list", () => {
    expect(featureName("cashierRing", "en")).toContain("one cashier phone with a cashier PIN");
    expect(featureName("cashierRing", "ar")).toContain("هاتف كاشير واحد");
    expect(featureName("staffExtras", "en")).toContain("more cashiers and waiters with PINs");
    const lock = renderToStaticMarkup(createElement(FeatureLock, { feature: "cashierRing", tier: 3, locale: "en" }));
    expect(lock).toContain("included from tier 3");
  });

  it("says the staff phone rings for orders and gives stamps only on tier 4", () => {
    const html = renderToStaticMarkup(createElement(StaffPhoneConfirm, { place: { businessId: "b", pageId: "p", name: "Cafe" }, ar: false, busy: false, onConfirm: () => undefined }));
    expect(html).toContain("ring for them, and give loyalty stamps on tier 4");
    expect(readFileSync("apps/owner/screens/counter/staff-setup.tsx", "utf8")).toContain('feature="cashierRing" tier={defaultFeatureTiers.cashierRing}');
  });

  it("keeps the stamp card, customers, daily view and waiter tables off the tier 3 screen", () => {
    const screen = readFileSync("apps/owner/screens/loyalty.tsx", "utf8");
    expect(screen).toContain('cashierOnly ? Promise.resolve() : ownerGet<Summary>');
    // Tier 3 returns with the cashiers before any tab is drawn.
    const tier3 = screen.slice(screen.indexOf("  if (cashierOnly) {"), screen.indexOf("  const tabs:"));
    expect(tier3).toContain("{cashiers}");
    expect(tier3).not.toMatch(/<Customers|<StampCard|role="tablist"/);
    const cashiers = readFileSync("apps/owner/screens/loyalty-parts/cashiers.tsx", "utf8");
    for (const part of ["const waiterTables = extras && takesTableOrders === true;",
      "{waiterTables && <Button type=\"button\" size=\"sm\" variant=\"outline\" onClick={() => setTablesFor",
      "{waiterTables && tablesFor?.id === cashier.id &&", '{waiterTables && <label className={field}>{tr("Tables (waiter)"']) {
      expect(cashiers).toContain(part);
    }
  });

  it("copies the customer's number into the stamp box whenever the open order changes, not only at first mount", () => {
    // The number is held above the Stamps page, so useState alone would leave the box empty for the next order. What the
    // cashier typed stays: only an empty box, or one still holding the earlier order's number, is filled.
    const stamps = readFileSync("apps/owner/screens/counter/use-stamps.ts", "utf8");
    expect(stamps).toContain('const orderPhone = order?.phone ?? "";');
    expect(stamps).toContain("if (found || (phone && phone !== filled.current)) return;");
    expect(stamps).toMatch(/setPhone\(orderPhone\);\s*\}, \[orderPhone\]\);/);
    expect(readFileSync("apps/owner/screens/counter/cashier-work.tsx", "utf8")).toContain("useStamps({ ar, base, state, order: openEntry?.order, onSignedOut })");
  });

  it("hides every stamp control on the cashier phone when the Worker says loyalty is off for the tier", () => {
    const read = (path: string) => readFileSync(`apps/owner/${path}`, "utf8");
    for (const [path, part] of [
      ["screens/counter/use-stamps.ts", "const loyalty = state?.loyalty !== false;"],
      ["screens/counter/cashier-work.tsx", "const loyalty = state.loyalty !== false;"],
      ["screens/counter/cashier-work.tsx", 'page === "stamps" && loyalty ?'],
      ["screens/counter/cashier-work.tsx", "stamps={loyalty}"],
      ["screens/counter/orders/requests.ts", "onStamp: loyalty ? onStamp : undefined, onStep: loyalty ? onStep : undefined"],
      ["screens/counter/stamps-page.tsx", "{loyalty && !state.program.enabled &&"],
      ["screens/counter/stamps-page.tsx", "{!loyalty ? null : !found && scanning ?"],
      ["screens/counter/stamps-page.tsx", "{loyalty && <StampHelp"],
      ["counter-ring/cashier-ring.tsx", "const stamp = staff?.loyalty && lines?.stamp ? {} : undefined;"],
    ] as const) expect(read(path)).toContain(part);
  });
});
