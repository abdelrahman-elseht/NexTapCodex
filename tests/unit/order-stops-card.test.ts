// The pure part of the "Orders now" card (apps/owner/order-stops/texts.ts): which lines it shows, a stop that has ended,
// the café's clock and the words. What is drawn is tests/ui/owner/order-stops.test.tsx.
import { describe, expect, it } from "vitest";
import { cafeClock, cardView, lateArrivals, lateText, nextStopEnd, problemText, runningStop, savedText, statusText, stopButtonText, typeName, type OrderStopsAnswer } from "@/apps/owner/order-stops/texts";

const now = Date.parse("2026-12-24T17:00:00Z");   // 7 PM in Cairo (winter)
const answer = (over: Partial<OrderStopsAnswer> = {}): OrderStopsAnswer => ({ stops: {}, timezone: "Africa/Cairo", pageFollowsTimes: true,
  orderTypes: ["dine_in", "delivery", "pickup"], booking: false, canStop: true, ...over });
const stopped = { delivery: { from: now - 1, until: now + 30 * 60_000 } };

describe("the Orders now card", () => {
  it("shows a line for each offered type only, stopped or open", () => {
    expect(cardView(answer({ stops: { ...stopped, pickup: { from: 1, until: null } }, orderTypes: ["dine_in", "delivery"] }), now)).toEqual({
      kind: "lines", canStop: true, lines: [{ type: "dine_in", stop: null }, { type: "delivery", stop: stopped.delivery }] });
    expect(cardView(answer({ orderTypes: [] }), now)).toEqual({ kind: "hidden" });
  });

  it("opens a type again once its stop has ended, and knows the next end", () => {
    const end = stopped.delivery.until;
    expect(runningStop(stopped, "delivery", end - 1)).toEqual(stopped.delivery);
    expect(runningStop(stopped, "delivery", end)).toBeNull();
    expect(runningStop({ delivery: { from: 1, until: null } }, "delivery", end)).not.toBeNull();
    expect(nextStopEnd({ ...stopped, pickup: { from: 1, until: now + 60_000 }, dine_in: { from: 1, until: null } }, now)).toBe(now + 60_000);
    expect(nextStopEnd(stopped, end)).toBeNull();
  });

  it("says for 2 minutes that a delivery or pickup already being sent can still arrive, never a table order", () => {
    const from = now - 60_000, until = now + 60_000;
    const stops = { delivery: { from, until: null }, pickup: { from: from - 60_000, until: null }, dine_in: { from, until: null } };
    expect(lateArrivals(stops, now)).toEqual({ types: ["delivery"], until });
    expect(lateArrivals(stops, until)).toBeNull();
    expect(lateArrivals({ dine_in: { from, until: null } }, now)).toBeNull();
    expect(lateText({ types: ["delivery"], until }, "en", "Africa/Cairo", false))
      .toBe("A delivery a customer was already sending can still arrive until 7:01 PM Cairo time.");
    expect(lateText({ types: ["delivery", "pickup"], until }, "ar", "Africa/Cairo", true))
      .toBe("قد يصل طلب توصيل أو حجز كان العميل قد بدأ إرساله، حتى الساعة 7:01 م بتوقيت القاهرة.");
  });

  it("stays away below the live-order tier unless a type is still stopped, and then offers no stop", () => {
    expect(cardView(answer({ canStop: false }), now)).toEqual({ kind: "hidden" });
    expect(cardView(answer({ canStop: false, stops: stopped }), now)).toMatchObject({ kind: "lines", canStop: false });
    expect(cardView(answer({ canStop: false, stops: stopped }), stopped.delivery.until)).toEqual({ kind: "hidden" });
  });

  it("offers no stop on a page that does not follow order times, only publishing it", () => {
    expect(cardView(answer({ pageFollowsTimes: false }), now)).toEqual({ kind: "publish_first" });
    expect(cardView(answer({ pageFollowsTimes: false, canStop: false, stops: stopped }), now)).toEqual({ kind: "hidden" });
  });

  it("writes times on the café's clock in both languages, whatever the phone's zone", () => {
    const at = Date.parse("2026-12-24T17:30:00Z");
    expect(cafeClock(at, "en", "Africa/Cairo")).toBe("7:30 PM");
    expect(cafeClock(at, "en", "Asia/Riyadh")).toBe("8:30 PM");
    expect(cafeClock(at, "en", "Not/AZone")).toBe("7:30 PM");
    expect(statusText({ from: 1, until: at }, "en", "Africa/Cairo")).toBe("Stopped until 7:30 PM Cairo time");
    expect(statusText({ from: 1, until: at }, "ar", "Africa/Cairo")).toBe("متوقف حتى الساعة 7:30 م بتوقيت القاهرة");
    expect(statusText({ from: 1, until: null }, "en", "Africa/Cairo")).toBe("Stopped until you turn it on");
    expect(statusText({ from: 1, until: null }, "ar", "Africa/Cairo")).toBe("متوقف حتى تشغّله");
    expect([statusText(null, "en", "Africa/Cairo"), statusText(null, "ar", "Africa/Cairo")]).toEqual(["Open", "مفتوح"]);
  });

  it("names what the button and the saved note did, a booking request by its own name", () => {
    expect(stopButtonText("delivery", "en", false)).toBe("Stop delivery");
    expect(stopButtonText("delivery", "ar", false)).toBe("إيقاف التوصيل");
    expect(stopButtonText("all", "ar", false)).toBe("إيقاف كل الطلبات");
    expect(stopButtonText(null, "en", false)).toBe("Choose what to stop");
    expect([typeName("pickup", "en", true), typeName("pickup", "en", false), typeName("delivery", "en", true)]).toEqual(["Booking requests", "Pickup", "Delivery"]);
    expect(savedText({ action: "resume", type: "delivery" }, "en", false)).toBe("Delivery: turned on.");
    expect(savedText({ action: "stop", type: "all", duration: "today" }, "ar", false)).toBe("كل الطلبات: تم الإيقاف.");
  });

  it("says a change was not saved, and that the phone is offline", () => {
    expect(problemText("conflict", "en", true)).toBe("Not saved. Try again.");
    expect(problemText("offline", "en", true)).toContain("No internet connection. Not saved.");
    expect(problemText("offline", "ar", false)).toContain("لا يوجد اتصال بالإنترنت");
  });
});
