// Covers offer start and end in the product's item window and Arabic or Persian digits in owner number boxes.
// Excludes server schedule rules (phase1-domain-real-d1.test.ts covers a future start waiting as "scheduled").
import { describe, expect, it } from "vitest";
import { localInputFrom, windowFromChoice, type OfferChoice } from "@/apps/owner/screens/live-editor/editors/offer-fields";
import { offerWindowFor, type OfferSchedule } from "@/apps/owner/screens/live-editor/editors/offers-api";
import { decimalText } from "@/apps/owner/number-text";

const now = new Date("2026-12-12T10:00:00.000Z");
const choice = (over: Partial<OfferChoice> = {}): OfferChoice => ({ mode: "percent", amount: "10", badge: null, ...over });
const offer = (over: Partial<OfferSchedule> = {}): OfferSchedule => ({
  id: "o1", revision: 1, generation: 1, startsAtUtc: "2026-12-10T10:00:00.000Z", endsAtUtc: "2026-12-20T10:00:00.000Z",
  state: "active", draft: { productIds: ["latte"], discount: { type: "percent", value: 10 }, badge: null }, ...over,
});

describe("offer dates in the item window", () => {
  it("round-trips a stored time through the date-time box in the device's time", () => {
    const local = localInputFrom("2026-12-14T09:30:00.000Z");
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(new Date(local).toISOString()).toBe("2026-12-14T09:30:00.000Z");
    expect(localInputFrom(null)).toBe("");
  });

  it("leaves empty boxes out, so saving starts now for 7 days", () => {
    expect(windowFromChoice(choice(), now, "en")).toEqual({});
    expect(offerWindowFor(null, {}, now)).toEqual({ startsAtUtc: "2026-12-12T10:00:00.000Z", endsAtUtc: "2026-12-19T10:00:00.000Z" });
  });

  it("keeps a chosen future start and end, for an offer that starts on a later day", () => {
    const start = localInputFrom("2026-12-14T07:00:00.000Z");
    const end = localInputFrom("2026-12-14T19:00:00.000Z");
    const chosen = windowFromChoice(choice({ startsAt: start, endsAt: end }), now, "en");
    expect(chosen).toEqual({ startsAtUtc: "2026-12-14T07:00:00.000Z", endsAtUtc: "2026-12-14T19:00:00.000Z" });
    expect(offerWindowFor(null, chosen, now)).toEqual(chosen);
  });

  it("treats a start in the past as now and refuses an end that is not after the start", () => {
    expect(windowFromChoice(choice({ startsAt: localInputFrom("2026-12-01T00:00:00.000Z") }), now, "en")).toEqual({});
    expect(() => windowFromChoice(choice({ startsAt: localInputFrom("2026-12-14T07:00:00.000Z"), endsAt: localInputFrom("2026-12-14T07:00:00.000Z") }), now, "en"))
      .toThrow("The offer must end after it starts and after now.");
    expect(() => windowFromChoice(choice({ endsAt: localInputFrom("2026-12-12T09:00:00.000Z") }), now, "ar")).toThrow("يجب أن ينتهي العرض");
  });

  it("keeps a scheduled offer's future start and end when it is edited without dates (offers screen)", () => {
    const scheduled = offer({ startsAtUtc: "2026-12-15T08:00:00.000Z", endsAtUtc: "2026-12-16T08:00:00.000Z", state: "scheduled" });
    expect(offerWindowFor(scheduled, undefined, now)).toEqual({ startsAtUtc: "2026-12-15T08:00:00.000Z", endsAtUtc: "2026-12-16T08:00:00.000Z" });
    // A running offer restarts from now and keeps its end, as before.
    expect(offerWindowFor(offer(), undefined, now)).toEqual({ startsAtUtc: "2026-12-12T10:00:00.000Z", endsAtUtc: "2026-12-20T10:00:00.000Z" });
  });
});

describe("Arabic and Persian digits in number boxes", () => {
  it("turns Arabic-Indic and Persian digits and the Arabic decimal mark into a plain number", () => {
    expect(decimalText("٣٥")).toBe("35");
    expect(decimalText("۱۲٫۵۰")).toBe("12.50");
    expect(decimalText("١٥٠ ج.م")).toBe("150.");
    expect(decimalText("12.5")).toBe("12.5");
  });
});
