// Covers the owner and staff fixes from the Dec 15 tier test pass: the staff phone setup lock, the pager screen while the
// plan loads, room under the quick-actions button, the phone Edit button below tier 3, and the staff plan card's message.
// Excludes the server side of the phone rename, which tests/integration/phase1-pager-subscriptions.test.ts covers.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OwnerAccessError, OwnerConflictError } from "@/apps/owner/api";
import { StaffSetupProblem, staffSetupFailure } from "@/apps/owner/screens/counter/staff-setup";
import { SCREEN_END_ROOM } from "@/apps/owner/quick-actions";
import { PhoneView } from "@/apps/owner/screens/pager-sections";
import type { PlanFeatureState } from "@/apps/owner/plan-features";

const plan = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock("@/apps/owner/plan-features", async (original) => ({
  ...(await original<typeof import("@/apps/owner/plan-features")>()),
  usePlanFeatures: () => plan.value,
}));

const tier2: PlanFeatureState = {
  tier: 2,
  features: { catalog: true, cart: true, offers: true, groupOrders: true, waiterScan: true, cashierRing: false, analyticsPack: false, loyalty: false, staffExtras: false },
  featureTiers: { catalog: 2, cart: 2, offers: 2, groupOrders: 2, waiterScan: 2, cashierRing: 3, analyticsPack: 3, loyalty: 4, staffExtras: 4 },
};

afterEach(() => { plan.value = undefined; });

describe("staff phone setup", () => {
  it("shows the plan lock when the plan has no staff phones, and the sign-in step only without a session", () => {
    expect(staffSetupFailure(new OwnerAccessError(403, "Not in plan", "feature_not_entitled"))).toBe("locked");
    expect(staffSetupFailure(new OwnerAccessError(401, "Sign in"))).toBe("signIn");
    // a signed-in person is told the Worker's reason, never to sign in
    expect(staffSetupFailure(new OwnerAccessError(403, "No", "forbidden"))).toBe("forbidden");
    expect(staffSetupFailure(new OwnerConflictError("manager_pin_required"))).toBe("manager_pin_required");
    expect(staffSetupFailure(new Error("Failed to fetch"))).toBe("offline");
  });

  it("says a manager is missing and links to where one is added, in both languages", () => {
    const place = { businessId: "biz", pageId: "branch 1", name: "Cafe" };
    const show = (reason: string, locale: "en" | "ar" = "en") => renderToStaticMarkup(<StaffSetupProblem reason={reason} place={place} locale={locale} />);
    expect(show("manager_pin_required")).toContain("Add a manager first");
    expect(show("manager_pin_required")).toContain('href="/owner/businesses/biz/pages/branch%201/loyalty"');
    expect(show("manager_pin_required")).not.toContain("Sign in");
    expect(show("manager_pin_required", "ar")).toContain("أضف مديرًا أولًا");
    expect(show("one_phone_below_tier_4")).toContain("Turn that one off in Loyalty stamps");
    expect(show("offline")).toContain("Check your internet connection");
    expect(show("offline")).toContain("Try again");
  });
});

describe("pager screen and the plan", () => {
  async function render() {
    const { default: PagerDevices } = await import("@/apps/owner/screens/pager-devices");
    return renderToStaticMarkup(<MemoryRouter><PagerDevices businessId="biz" pageId="page" locale="en" /></MemoryRouter>);
  }

  it("shows no plan-locked control and no lock until the plan is read", async () => {
    plan.value = undefined;
    const html = await render();
    expect(html).not.toContain("Connect this phone");
    expect(html).not.toContain("Send a test ring");
    expect(html).not.toContain("data-feature=");
  });

  it("shows the tier 3 lock in place of the ring controls on tier 2", async () => {
    plan.value = tier2;
    const html = await render();
    expect(html).toContain('data-feature="cashierRing"');
    expect(html).not.toContain("Connect this phone");
    expect(html).not.toContain("Send a test ring");
  });
});

describe("phone rename on a locked tier", () => {
  const device = { id: "d1", label: "Front", tables: "1-3", createdAt: "2026-12-15T00:00:00Z", thisDevice: false };
  const props = { locale: "en" as const, pageName: "Pager devices", device, index: 0, tableCount: 10, added: "15 Dec", busy: false,
    onSave: () => undefined, onBack: () => undefined, onRemove: () => undefined };

  it("hides the name and Save when the plan has no cashier ring, and keeps Remove either way", () => {
    const open = renderToStaticMarkup(<PhoneView {...props} />);
    const locked = renderToStaticMarkup(<PhoneView {...props} canEdit={false} />);
    expect(open).toContain(">Save<");
    expect(locked).not.toContain(">Save<");
    expect(locked).not.toContain("<input");
    for (const html of [open, locked]) expect(html).toContain("Remove phone");
  });
});

describe("room under the quick-actions button", () => {
  it("leaves room at the end of every phone screen and none on wide screens", () => {
    expect(SCREEN_END_ROOM).toContain("pb-[calc(5rem+env(safe-area-inset-bottom))]");
    expect(SCREEN_END_ROOM).toContain("md:pb-0");
    expect(readFileSync("apps/owner/workspace.tsx", "utf8")).toContain("`nx-screen ${SCREEN_END_ROOM}`");
  });
});
