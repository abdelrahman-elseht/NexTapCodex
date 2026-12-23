// Owns what the owner app's one late-minutes read asks for and keeps (apps/owner/counter-ring/late.ts, trial "I got it"): it carries
// the age of the oldest order the phone's list still waits on, asks nothing extra, and is not repeated by a screen that opens again at once.
import { afterEach, describe, expect, it, vi } from "vitest";

async function app(age: number, answer: { minutes: number; orders?: { received: string[] } } | null) {
  const asked: string[] = [], kept: unknown[] = [];
  vi.resetModules();
  vi.doMock("../../apps/owner/counter-mode", () => ({ isCounterPhone: () => false }));
  vi.doMock("../../apps/owner/api", () => ({ ownerPath: (business: string, page: string, suffix = "") => `/owner/${business}/${page}${suffix}`,
    ownerRequest: async (path: string) => { asked.push(path); if (!answer) throw new Error("offline"); return answer; } }));
  vi.doMock("../../apps/owner/order-history/store", () => ({ oldestAwaitingAge: async () => age, markKeptFromWorker: async (orders: unknown) => { kept.push(orders); } }));
  const { askWhenWaiting } = await import("../../apps/owner/counter-ring/late");
  return { asked, kept, open: async () => { await askWhenWaiting("/owner/businesses/b/pages/p/counter"); await new Promise((resolve) => setTimeout(resolve, 0)); } };
}

afterEach(() => { vi.useRealTimers(); vi.doUnmock("../../apps/owner/counter-mode"); vi.doUnmock("../../apps/owner/api"); vi.doUnmock("../../apps/owner/order-history/store"); });

describe("the late-minutes read", () => {
  it("is made as the list opens only when it waits on an order, carries that order's age, and keeps what comes back", async () => {
    const waiting = await app(61_000, { minutes: 5, orders: { received: ["x"] } });
    await waiting.open();
    expect([waiting.asked, waiting.kept]).toEqual([["/owner/b/p/late-orders?age=61000"], [{ received: ["x"] }]]);
    const none = await app(0, { minutes: 5 });
    await none.open();
    expect([none.asked, none.kept]).toEqual([[], []]);
  });

  it("is one request for a screen opened again within 15 seconds, and asks again at once after a failure", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const phone = await app(1000, { minutes: 5 });
    await phone.open(); await phone.open();
    vi.setSystemTime(Date.now() + 14_000); await phone.open();
    expect(phone.asked).toHaveLength(1);
    vi.setSystemTime(Date.now() + 2000); await phone.open();
    expect(phone.asked).toHaveLength(2);
    const offline = await app(1000, null);
    await offline.open(); await offline.open();
    expect(offline.asked).toHaveLength(2);
  });
});
