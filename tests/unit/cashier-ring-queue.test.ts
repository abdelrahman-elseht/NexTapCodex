// The cashier's red screen (apps/owner/counter-ring/ring-queue.ts): which orders it lists, what its main button does for
// each, and the words a cashier reads when a request fails (screens/counter/problem.ts, O-19).
import { describe, expect, it } from "vitest";
import { itemCount, ringKind, ringQueue } from "@/apps/owner/counter-ring/ring-queue";
import type { CounterOrder } from "@/apps/owner/counter-ring/store";
import type { Holding } from "@/apps/owner/screens/counter/orders/held-answer";
import type { OrderRecord } from "@/apps/owner/screens/counter/orders/session";
import { linesOf } from "@/apps/owner/screens/counter/orders/tabs";
import { problem } from "@/apps/owner/screens/counter/problem";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function order(n: number, more: Record<string, unknown> = {}, listed: Partial<CounterOrder> = {}): CounterOrder {
  const value = { table: String(n), name: `Guest ${n}`, id: id(n), items: [{ n: "Latte", q: 2 }], receivedAt: n, ...more };
  return { tag: `pager-${n}-${id(n)}`, title: "", body: "", test: false, at: n, url: `/owner/businesses/b/pages/p/pager-devices#order=${Buffer.from(JSON.stringify(value)).toString("base64url")}`, ...listed };
}
const none: Holding<null> = { held: null, sending: [], failed: [] };
const records = (entries: Array<[number, OrderRecord["marks"]]> = []) => new Map(entries.map(([n, marks]) => [id(n), { key: id(n), marks } as OrderRecord]));
const keys = (list: CounterOrder[]) => list.map((one) => linesOf(one)!.id);

describe("the orders the red screen lists", () => {
  it("lists the newest last, without one whose answer is held or on its way", () => {
    const answer = (n: number) => ({ id: id(n), action: "done" as const, payload: null });
    const holding = { held: answer(1), sending: [answer(2)], failed: [] };
    expect(keys(ringQueue([order(4), order(3), order(2), order(1)], holding, records()))).toEqual([id(3), id(4)]);
  });

  it("puts a failed send back, so the order is never lost", () => {
    const holding = { held: null, sending: [], failed: [{ id: id(1), action: "done" as const, payload: null, problem: "offline" as const }] };
    expect(keys(ringQueue([order(2), order(1)], holding, records()))).toEqual([id(1), id(2)]);
  });

  it("leaves out one answered on another phone or closed in New, and keeps one with only a typed number", () => {
    const list = [order(4), order(3), order(2), order(1, {}, { answeredAt: 5 })];
    expect(keys(ringQueue(list, none, records([[2, { state: "done" }], [3, { closedAt: 1 }], [4, {}]])))).toEqual([id(4)]);
  });
});

describe("the main button", () => {
  const kind = (value: CounterOrder, more: Partial<{ signedIn: boolean; loyalty: boolean; gone: boolean; typed: boolean }> = {}) =>
    ringKind(value, linesOf(value), { signedIn: true, loyalty: true, gone: false, typed: false, ...more });

  it("confirms only an order that needs no one to look first", () => {
    expect(kind(order(1))).toBe("confirm");
    for (const needs of [{ repeat: true }, { flagged: true }, { groupStamps: 2 }]) expect(kind(order(1, needs))).toBe("open");
    expect(kind(order(1), { signedIn: false })).toBe("open");
    expect(kind(order(1), { gone: true })).toBe("open");
    expect(kind(order(1), { typed: true })).toBe("open");
  });

  it("confirms a group order with its friends' stamps, unless the guest who ordered still has to give a number", () => {
    expect(kind(order(1, { groupStamps: 2, phone: "01012345678", stamp: true }))).toBe("confirm");
    // without that guest's number the server stamps none of them: a person types it in New
    expect(kind(order(1, { groupStamps: 2, stampByPhone: true }))).toBe("open");
    expect(kind(order(1, { groupStamps: 2, phone: "01012345678", stamp: true }), { loyalty: false })).toBe("open");
    expect(kind(order(1, { groupStamps: 2, phone: "01012345678", stamp: true, repeat: true }))).toBe("open");
  });

  it("only stops the ring for a test or an order without its number", () => {
    expect(kind(order(1, {}, { test: true }))).toBe("stop");
    expect(kind(order(1, { id: undefined }))).toBe("stop");
    expect(kind({ ...order(1), url: null })).toBe("stop");
  });

  it("counts items, and says when the notification cut some off", () => {
    expect(itemCount(linesOf(order(1, { items: [{ n: "Latte", q: 2 }, { n: "Cake", q: 1 }] }))!)).toEqual({ count: 3, more: false });
    expect(itemCount(linesOf(order(1, { truncated: 4 }))!)).toEqual({ count: 6, more: true });
  });
});

describe("a failed request on the cashier phone", () => {
  const read = (error: string, status: number, ar = false) => problem({ ok: false, status, error, body: {} }, ar, "Free coffee");

  it("says no connection and an ended sign-in apart", () => {
    expect(read("offline", 0)).toBe("No connection. Check the internet, then try again.");
    for (const error of ["unauthorized", "counter_required", "cashier_sign_in_required"]) expect(read(error, 401)).toBe("Your sign-in ended. Sign in again.");
    expect(read("offline", 0, true)).not.toContain("تسجيل");
    expect(read("unauthorized", 401, true)).toContain("انتهى تسجيل دخولك");
  });
});
