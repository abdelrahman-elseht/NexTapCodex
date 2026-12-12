// Covers which guide features the How to use screen reads for a business, at the owner API boundary.
import { afterEach, describe, expect, it, vi } from "vitest";

const answers = new Map<string, unknown>();
vi.mock("@/apps/owner/api", () => ({
  ownerBusinessPath: (businessId: string, suffix = "") => `/owner/businesses/${businessId}${suffix}`,
  ownerRequest: (path: string) => (answers.has(path) ? Promise.resolve(answers.get(path)) : Promise.reject(new Error("offline"))),
  ownerGet: (_businessId: string, _pageId: string, suffix: string) =>
    (answers.has(suffix) ? Promise.resolve(answers.get(suffix)) : Promise.reject(new Error("offline"))),
}));

const { businessFeatures } = await import("@/apps/owner/screens/help");

describe("How to use: features of this business", () => {
  afterEach(() => answers.clear());

  it("hides order, stamp and delivery topics when the plan has no cart", async () => {
    answers.set("/owner/businesses/b1/plan-usage", { entitlements: { catalog: true, cart: false } });
    expect(await businessFeatures("b1", "p1", true)).toEqual({ orders: false, loyalty: false, catalog: true, delivery: false });
  });

  it("reads stamps and order types on a page that runs in the store", async () => {
    answers.set("/owner/businesses/b1/plan-usage", { entitlements: { catalog: true, cart: true } });
    answers.set("/loyalty/settings", { program: { enabled: false } });
    answers.set("/order-modes", { orderModes: ["onsite", "pickup"] });
    expect(await businessFeatures("b1", "p1", true)).toEqual({ orders: true, loyalty: false, catalog: true, delivery: false });
  });

  it("shows everything it could not read, so no needed topic is lost", async () => {
    expect(await businessFeatures("b1", "p1", true)).toEqual({ orders: true, loyalty: true, catalog: true, delivery: true });
    expect((await businessFeatures("b1", "p1", false)).orders).toBe(false);
  });
});
