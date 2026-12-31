// Owns what the owner app's one late-minutes read asks for and keeps (apps/owner/counter-ring/late.ts, "I got it"): it carries
// the age of the oldest order the phone's list still waits on, asks nothing extra, and is not repeated by a screen that opens again at once.
import { afterEach, describe, expect, it, vi } from "vitest";

async function app(age: number, answer: { minutes: number; orders?: { received: string[] } } | null) {
  const asked: string[] = [], kept: unknown[] = [];
  vi.resetModules();
  vi.doMock("../../apps/owner/counter-mode", () => ({ isCounterPhone: () => false }));
  vi.doMock("../../apps/owner/api", () => ({ ownerPath: (business: string, page: string, suffix = "") => `/owner/${business}/${page}${suffix}`,
    ownerRequest: async (path: string) => { asked.push(path); if (!answer) throw new Error("offline"); return answer; } }));
  vi.doMock("../../apps/owner/order-history/store", () => ({ oldestAwaitingAge: async () => age, markKeptFromWorker: async (orders: unknown) => { kept.push(orders); } }));
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" }), worker = new EventTarget();
  vi.stubGlobal("document", page);
  vi.stubGlobal("navigator", { serviceWorker: worker });
  const { askWhenWaiting, refreshLate } = await import("../../apps/owner/counter-ring/late");
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const show = (state: "hidden" | "visible") => { page.visibilityState = state; page.dispatchEvent(new Event("visibilitychange")); };
  return { asked, kept, open: async () => { await askWhenWaiting("/owner/businesses/b/pages/p/counter"); await settle(); },
    read: async () => { await refreshLate({ businessId: "b", pageId: "p" }); await settle(); },
    leaveAndReturn: () => { show("hidden"); show("visible"); },
    push: async (data: unknown) => { worker.dispatchEvent(new MessageEvent("message", { data })); await settle(); await settle(); } };
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.doUnmock("../../apps/owner/counter-mode"); vi.doUnmock("../../apps/owner/api"); vi.doUnmock("../../apps/owner/order-history/store"); });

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

  it("asks again on a return to the app within 15 seconds only while an order waits, once however many lists are open", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const waiting = await app(1000, { minutes: 5 });
    await waiting.read();
    waiting.leaveAndReturn();
    await Promise.all([waiting.read(), waiting.read()]);
    await waiting.read();
    expect(waiting.asked).toHaveLength(2);
    const none = await app(0, { minutes: 5 });
    await none.read();
    none.leaveAndReturn();
    await none.read(); await none.read();
    expect(none.asked).toEqual(["/owner/b/p/late-orders"]);
  });

  it("keeps the marks a push put on this phone's orders, so open screens repaint", async () => {
    const phone = await app(0, null);
    await phone.push({ type: "nextap-order-marks", cancelled: ["x"] });
    await phone.push({ type: "nextap-pager-open", url: "/owner/" });
    expect(phone.kept).toEqual([{ cancelled: ["x"] }]);
  });
});

describe("Late on the ringing screen", () => {
  it("counts from when the guest sent the order, not from when it rang here", async () => {
    vi.resetModules();
    const { isLate } = await import("../../apps/owner/counter-ring/late");
    const { pagerOrderHash } = await import("../../apps/owner/screens/pager-order");
    const sent = Date.now() - 90_000, rang = Date.now() - 15_000;
    const url = `/owner/businesses/b/pages/p/pager-devices${pagerOrderHash({ table: "4", name: "", items: [{ n: "Latte", q: 1 }], note: "", truncated: 0, receivedAt: sent })}`;
    // a minute's wait: late by when it was sent, not by when it rang; an order without its details goes by when it came
    expect(isLate({ at: rang, url }, 1)).toBe(true);
    expect(isLate({ at: rang, url: "/owner/businesses/b/pages/p/pager-devices" }, 1)).toBe(false);
  });
});
