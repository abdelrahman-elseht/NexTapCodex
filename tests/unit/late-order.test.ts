// Covers the late-order rule (workers/phase1-foundation/src/domain/late-order.ts) and the cashier phone's use of it:
// before, at and after the owner's minutes, answered orders, the missing setting, and the "answered" mark in counter mode.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isLateOrder, lateDueAt, lateMinutesOrDefault, LATE_MINUTES_DEFAULT, parseLateMinutes } from "../../workers/phase1-foundation/src/domain/late-order";

const minute = 60_000;
const arrivedAt = Date.UTC(2026, 11, 12, 10, 0, 0);

describe("late order rule", () => {
  it("is not late before the minutes pass, is late at exactly the minutes and after", () => {
    const late = (now: number, minutes: unknown = 3) => isLateOrder({ arrivedAt, answeredAt: null, minutes, now });
    expect(late(arrivedAt)).toBe(false);
    expect(late(arrivedAt + 3 * minute - 1)).toBe(false);
    expect(late(arrivedAt + 3 * minute)).toBe(true);
    expect(late(arrivedAt + 90 * minute)).toBe(true);
  });

  it("is never late once the order was answered, even long after the minutes", () => {
    expect(isLateOrder({ arrivedAt, answeredAt: arrivedAt + 10 * minute, minutes: 1, now: arrivedAt + 60 * minute })).toBe(false);
  });

  it("uses 5 minutes when the setting is missing or invalid", () => {
    expect(LATE_MINUTES_DEFAULT).toBe(5);
    for (const missing of [undefined, null, 0, 241, 2.5, "7", Number.NaN]) {
      expect(lateMinutesOrDefault(missing)).toBe(5);
      expect(lateDueAt(arrivedAt, missing)).toBe(arrivedAt + 5 * minute);
    }
    expect(isLateOrder({ arrivedAt, answeredAt: null, minutes: undefined, now: arrivedAt + 5 * minute - 1 })).toBe(false);
    expect(isLateOrder({ arrivedAt, answeredAt: null, minutes: undefined, now: arrivedAt + 5 * minute })).toBe(true);
  });

  it("accepts whole minutes from 1 to 240 only", () => {
    expect([1, 5, 60, 240].map(parseLateMinutes)).toEqual([1, 5, 60, 240]);
    expect([0, -1, 241, 1.5, "5", null, undefined, Number.POSITIVE_INFINITY].map(parseLateMinutes)).toEqual(Array(8).fill(null));
  });
});

describe("late orders in counter mode", () => {
  beforeEach(() => vi.resetModules());

  async function startStore() {
    vi.doMock("../../apps/owner/counter-ring/ringer", () => ({ Ringer: class { unlock = vi.fn(async () => true); start = vi.fn(async () => "ringing"); stop = vi.fn(); off = vi.fn(); prepare = vi.fn(); shown = vi.fn(); ringing = false; } }));
    vi.doMock("../../apps/owner/counter-ring/wake-lock", () => ({ ScreenAwake: class { keep = vi.fn(async () => undefined); release = vi.fn(); state = "off"; } }));
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    vi.stubGlobal("window", { dispatchEvent: () => true, location: { origin: "https://owner.nextap.example" } });
    return import("../../apps/owner/counter-ring/store");
  }

  it("marks the order answered by its server id, so it is no longer late; test rings are never late", async () => {
    const store = await startStore();
    const { isLate } = await import("../../apps/owner/counter-ring/late");
    await store.turnCounterRingOn();
    const id = "0a1b2c3d-0000-4000-8000-000000000001";
    const message = { type: store.ORDER_MESSAGE, tag: `pager-4-1765533600000-${id}`, title: "Table 4", body: "", url: "https://owner.nextap.example/owner/businesses/b/pages/p/x" };
    await store.receiveOrder(store.readOrderMessage(message, "https://owner.nextap.example", arrivedAt)!, () => undefined);
    const waiting = store.getCounterState().orders[0]!;
    expect(isLate(waiting, 5, arrivedAt + 6 * minute)).toBe(true);
    store.markOrderAnswered("other-id", arrivedAt + 7 * minute);
    expect(store.getCounterState().orders[0]!.answeredAt).toBeUndefined();
    store.markOrderAnswered(id, arrivedAt + 7 * minute);
    const answered = store.getCounterState().orders[0]!;
    expect(answered.answeredAt).toBe(arrivedAt + 7 * minute);
    expect(isLate(answered, 5, arrivedAt + 60 * minute)).toBe(false);
    expect(isLate({ at: arrivedAt, test: true, url: null }, 5, arrivedAt + 60 * minute)).toBe(false);
  });

  it("stops at once, but keeps the answer for the next opening only once the history's write has ended, well or not", async () => {
    const store = await startStore();
    const saved = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value), removeItem: (key: string) => void saved.delete(key) });
    const keptAnswers = () => (JSON.parse(saved.get(store.HANDLED_KEY) ?? "[]") as Array<{ answeredAt?: number }>).map((order) => order.answeredAt);
    await store.turnCounterRingOn();
    for (const end of ["saved", "failed"]) {
      const id = `0a1b2c3d-0000-4000-8000-00000000000${end.length}`, tag = `pager-4-1-${id}`, now = Date.now();
      await store.receiveOrder({ tag, title: "Table 4", body: "", url: null, test: false, at: now }, () => undefined);
      expect(store.getCounterState().ringing).toBe(true);
      let finish = () => {};
      store.markOrderAnswered(id, now, new Promise<void>((done, fail) => { finish = () => end === "saved" ? done() : fail(new Error("no history")); }));
      store.dismissOrders([tag]);
      expect(store.getCounterState()).toMatchObject({ ringing: false, orders: [] });
      expect(store.getCounterState().handled[0]!.answeredAt).toBe(now);
      expect(keptAnswers()[0]).toBeUndefined();
      finish();
      await vi.waitFor(() => expect(keptAnswers()[0]).toBe(now));
    }
  });
});
