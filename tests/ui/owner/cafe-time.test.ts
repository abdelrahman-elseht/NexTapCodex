// Guards the café's clock on the cashier and ring screens: the zone comes with the "Stop orders" read the screens already
// make, is kept on the phone, and order and card times are written on it, not on the phone's clock.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showCafe } from "@/apps/owner/order-history/safety";
import { counterStopsSource } from "@/apps/owner/order-stops/sources";
import { clock as orderClock } from "@/apps/owner/screens/counter/orders/words";
import { clock as cardClock } from "@/apps/owner/screens/counter/problem";
import { stampProblem } from "@/apps/owner/screens/order-stamp";

const midnightUtc = Date.UTC(2026, 0, 15);

describe("times on the cashier and ring screens", () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ stops: {}, timezone: "Asia/Tokyo" }), { headers: { "content-type": "application/json" } })));
  });
  afterEach(() => { showCafe(""); vi.unstubAllGlobals(); });

  it("uses the café's zone once it has been read", async () => {
    await counterStopsSource("/owner/businesses/b1/pages/p1/counter", () => undefined).read();
    showCafe("p1");
    expect(orderClock(midnightUtc, false)).toBe("9:00 AM");
    expect(cardClock(new Date(midnightUtc).toISOString(), false)).toBe("9:00 AM");
    expect(stampProblem("too_soon", false, new Date(midnightUtc).toISOString())).toContain("9:00 AM");
  });
});
