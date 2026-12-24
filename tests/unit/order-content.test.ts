// Owns the sealing of a waiting order's kept contents (domain/order-content.ts): it opens only for the page and order it was
// sealed for, with the same secret, and an order goes on without it when there is no secret. The rows and the read are
// phase1-order-contents.test.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { openOrder, sealOrder } from "../../workers/phase1-foundation/src/domain/order-content";

const env = { VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" };
const message = { orderId: "o", tableNumber: "5", customerName: "Sara Magdy", items: [{ name: "Latte", quantity: 2 }] };

afterEach(() => { vi.restoreAllMocks(); });

describe("kept order contents", () => {
  it("open for that page's order alone, sealed afresh each time", async () => {
    const sealed = (await sealOrder(env, "p", "o", message))!;
    expect(await openOrder(env, "p", "o", sealed)).toMatchObject({ o: "o", table: "5", name: "Sara Magdy", items: [{ n: "Latte", q: 2 }] });
    expect(await sealOrder(env, "p", "o", message)).not.toBe(sealed);
    for (const [page, order, secret] of [["other", "o", env], ["p", "other", env], ["p", "o", { VAPID_PRIVATE_KEY: "x".repeat(43) }], ["p", "o", {}]] as const) {
      expect(await openOrder(secret, page, order, sealed)).toBeNull();
    }
  });

  it("are not kept without the secret, said in one line that names nothing of the order", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const secret of [{}, { VAPID_PRIVATE_KEY: "short" }]) expect(await sealOrder(secret, "p", "o", message)).toBeNull();
    expect(warn.mock.calls).toEqual([["order_contents_not_kept", "no_secret"], ["order_contents_not_kept", "no_secret"]]);
  });
});
