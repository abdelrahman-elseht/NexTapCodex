// Covers what Help reads about a business before it shows topics, at the owner API boundary.
import { afterEach, describe, expect, it, vi } from "vitest";

const answers = new Map<string, unknown>();
vi.mock("@/apps/owner/api", () => ({
  ownerBusinessPath: (businessId: string, suffix = "") => `/owner/businesses/${businessId}${suffix}`,
  ownerRequest: (path: string) => (answers.has(path) ? Promise.resolve(answers.get(path)) : Promise.reject(new Error("offline"))),
  ownerGet: (_businessId: string, _pageId: string, suffix: string) =>
    (answers.has(suffix) ? Promise.resolve(answers.get(suffix)) : Promise.reject(new Error("offline"))),
}));

const { readHelpContext } = await import("@/apps/owner/screens/help/context");
const { visibleDocs } = await import("@/apps/owner/help/visible");
const { helpDocs } = await import("@/apps/owner/help/topics/docs");
const { forgetPlanFeatures } = await import("@/apps/owner/plan-features");

const planUsage = (features: Record<string, boolean>) => ({ tier: 4, entitlements: { features }, featureTiers: {} });

describe("How to use: features of this business", () => {
  afterEach(() => { answers.clear(); forgetPlanFeatures(); });

  it("hides order, stamp and delivery topics when the plan has no cart", async () => {
    answers.set("/owner/businesses/b1/plan-usage", planUsage({ catalog: true, cart: false, cashierRing: false, loyalty: false }));
    const context = await readHelpContext("b1", "p1", true, "owner");
    const shown = visibleDocs(helpDocs, context);
    for (const id of ["pager", "new-order", "stamp", "order-charges"]) expect(shown.map((doc) => doc.id)).not.toContain(id);
    expect(shown.map((doc) => doc.id)).toContain("sold-out");
  });

  it("reads stamps and order types on a page that runs in the store", async () => {
    answers.set("/owner/businesses/b1/plan-usage", planUsage({ catalog: true, cart: true, cashierRing: true, loyalty: true }));
    answers.set("/loyalty/settings", { program: { enabled: false } });
    answers.set("/order-modes", { orderModes: ["onsite", "pickup"] });
    expect(await readHelpContext("b1", "p1", true, "owner")).toMatchObject({ store: true, loyaltyOn: false, delivery: false });
  });

  it("shows everything it could not read, so no needed topic is lost", async () => {
    const context = await readHelpContext("b1", "p1", true, "owner");
    expect(context).toMatchObject({ plan: null, loyaltyOn: null, delivery: null });
    expect(visibleDocs(helpDocs, context)).toHaveLength(helpDocs.length);
    const elsewhere = await readHelpContext("b1", "p1", false, "owner");
    expect(visibleDocs(helpDocs, elsewhere).map((doc) => doc.id)).not.toContain("pager");
  });
});
