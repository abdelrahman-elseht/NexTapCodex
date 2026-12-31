// What the open connections are told of a cashier's request for a gift (workers/phase1-foundation/src/order-book-object.ts,
// order-book-unrung.ts, domain/order-book-ask.ts): the phone that sent the order learns of the request, another does not, and the
// staff's screens learn how it stands. Excludes the rules of asking and answering (tests/integration/phase1-loyalty-gift-approval.test.ts).
import { describe, expect, it } from "vitest";
import { historyD1 } from "../fixtures/order-history-d1";
import { fakeOrderBook } from "../fixtures/order-book-object-fake";

type Stub = {
  guard(pageId: string, input: object): Promise<{ ok: boolean }>;
  swapAsk(pageId: string, orderId: string, to: string | null, from?: string): Promise<boolean>;
};
const orderId = "11111111-1111-4111-8111-111111111111", device = "a".repeat(32);

describe("a request for a gift on the live connections", () => {
  it("reaches the order's phone and the staff's screens, without who the guest is", async () => {
    const fake = fakeOrderBook(historyD1().db);
    const stub = fake.namespace.get("page") as unknown as Stub;
    expect(await stub.guard("page", { table: "4", device, orderId, timeZone: "Africa/Cairo" })).toMatchObject({ ok: true });
    const heard = { own: [] as object[], other: [] as object[], staff: [] as object[] };
    const socket = (into: object[], phone: string) => ({ send: (text: string) => into.push(JSON.parse(text) as object), deserializeAttachment: () => ({ device: phone }) });
    const sockets: Record<string, unknown[]> = { [orderId]: [socket(heard.own, device), socket(heard.other, "b".repeat(32))], staff: [socket(heard.staff, "")] };
    (fake.objects.get("page") as unknown as { ctx: { getWebSockets(tag: string): unknown[] } }).ctx.getWebSockets = (tag) => sockets[tag] ?? [];

    const at = Date.now();
    const ask = { i: "cashier-1", n: "Mona", g: ["A free latte", "لاتيه مجاني"], t: 14300, w: 8800, c: "EGP", at };
    expect(await stub.swapAsk("page", orderId, JSON.stringify(ask))).toBe(true);
    const named = { en: "A free latte", ar: "لاتيه مجاني", totalMinor: 14300, withGiftMinor: 8800, currency: "EGP", until: at + 600_000 };
    expect(heard.own).toEqual([{ state: "waiting", giftAsk: named }]);
    expect(heard.other).toEqual([{ state: "waiting" }]);
    expect(heard.staff).toEqual([{ type: "gift", id: orderId, giftAsk: { ...named, by: "Mona", state: "waiting" } }]);

    expect(await stub.swapAsk("page", orderId, JSON.stringify({ ...ask, s: "declined" }), JSON.stringify(ask))).toBe(true);
    expect(heard.own.at(-1)).toEqual({ state: "waiting" });
    expect(heard.staff.at(-1)).toEqual({ type: "gift", id: orderId, giftAsk: { ...named, by: "Mona", state: "declined" } });
    // the text it was read as is gone, so nothing is written or sent
    expect(await stub.swapAsk("page", orderId, null, JSON.stringify(ask))).toBe(false);
    expect([heard.own.length, heard.staff.length]).toEqual([2, 2]);
  });
});
