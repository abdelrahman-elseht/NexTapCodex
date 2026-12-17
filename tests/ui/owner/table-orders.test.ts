// Covers whether the owner app shows the table count and waiter tables (apps/owner/table-orders.ts): it follows the
// server's tableOrders (true on a "general" page, as before business types), and shows them when it cannot tell.
// Server rule: tests/unit/business-type-extras.test.ts and tests/integration/phase1-owner-profile-settings.test.ts.
import { afterEach, describe, expect, it, vi } from "vitest";

const answers = new Map<string, unknown>();
vi.mock("@/apps/owner/api", () => ({
  ownerGet: (_businessId: string, _pageId: string, suffix: string) =>
    (answers.has(suffix) ? Promise.resolve(answers.get(suffix)) : Promise.reject(new Error("offline"))),
}));

const { readTakesTableOrders } = await import("@/apps/owner/table-orders");

describe("owner app: waiter tables and table count", () => {
  afterEach(() => answers.clear());

  it("shows them on a general page even though its order types leave out on-site", async () => {
    answers.set("/order-modes", { presetOrderModes: ["pickup", "delivery"], orderModes: ["pickup", "delivery"], tableOrders: true });
    expect(await readTakesTableOrders("b1", "p1")).toBe(true);
  });

  it("hides them on a page without table orders (a pharmacy, or a restaurant with on-site off)", async () => {
    answers.set("/order-modes", { presetOrderModes: ["onsite", "pickup", "delivery"], orderModes: ["pickup", "delivery"], tableOrders: false });
    expect(await readTakesTableOrders("b1", "p1")).toBe(false);
  });

  it("keeps them shown when the answer does not say or cannot be read", async () => {
    answers.set("/order-modes", { orderModes: ["delivery"] });
    expect(await readTakesTableOrders("b1", "p1")).toBe(true);
    answers.clear();
    expect(await readTakesTableOrders("b1", "p1")).toBe(true);
  });
});
