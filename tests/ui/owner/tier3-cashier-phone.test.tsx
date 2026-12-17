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

  it("keeps the program, guest tools, daily view and waiter tables off the tier 3 screen", () => {
    const screen = readFileSync("apps/owner/screens/loyalty.tsx", "utf8");
    expect(screen).toContain('cashierOnly ? Promise.resolve(null) : ownerGet<Summary>');
    for (const part of ['{!cashierOnly && <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Program"',
      '{!cashierOnly && <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Remove a guest"',
      "{!cashierOnly && program.enabled && <section", "const waiterTables = extras && takesTableOrders === true;",
      "{waiterTables && <Button type=\"button\" size=\"sm\" variant=\"outline\" onClick={() => setTablesFor",
      "{waiterTables && tablesFor?.id === cashier.id &&", '{waiterTables && <label className={field}>{tr("Tables (waiter)"']) {
      expect(screen).toContain(part);
    }
  });

  it("copies the guest's number into the stamp box whenever the opened order changes, not only at first mount", () => {
    // The panel stays mounted while an order opens from the counter list (hash change), so useState alone left the box empty.
    const app = readFileSync("apps/owner/screens/counter/cashier-app.tsx", "utf8");
    expect(app).toContain('const orderPhone = order?.phone ?? "";');
    expect(app).toContain("useEffect(() => { if (orderPhone) setPhone(orderPhone); }, [orderPhone]);");
  });

  it("hides every stamp control on the cashier phone when the Worker says loyalty is off for the tier", () => {
    const app = readFileSync("apps/owner/screens/counter/cashier-app.tsx", "utf8");
    expect(app).toContain("const loyalty = state.loyalty !== false;");
    for (const part of ["onStamp={!loyalty ? undefined :", "{loyalty && !state.program.enabled &&", "{!loyalty ? null : !found && scanning ?", "{loyalty && <StampHelp"]) {
      expect(app).toContain(part);
    }
  });
});
