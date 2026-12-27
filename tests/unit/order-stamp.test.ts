// Owns what the staff screens say about an order's stamp after Confirm (apps/owner/screens/order-stamp.ts): the outcome line, the
// reason there is none in both languages, and when Stamp can still help. The card's taps are browser checks (no DOM here); the
// Worker's side is tests/integration/phase1-loyalty-confirm.test.ts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canStampAgain, orderStampKey, readConfirm, stampedText, stampProblem } from "../../apps/owner/screens/order-stamp";

const card = { firstName: "Ali", stamps: 4, stampsNeeded: 5, rewardsReady: 0 };
const REASONS = ["already_stamped", "too_soon", "cashier_daily_cap", "loyalty_off", "feature_not_entitled", "cashier_sign_in_required", "no_number", "invalid_phone", "order_cancelled",
  "below_minimum", "minimum_confirm_required", "order_not_found", "undo_unavailable", "offline"];

describe("the stamp Confirm gave", () => {
  it("says the count, and a free item that is ready", () => {
    expect(stampedText(card, false)).toBe("Stamped: 4 of 5");
    expect(stampedText({ ...card, stamps: 5, rewardsReady: 1 }, false)).toBe("Stamped: 0 of 5 · free item ready");
    expect(stampedText(card, true)).toBe("تم الختم: 4 من 5");
  });

  it("reads the Worker's answer: a stamp, a reason, another phone first, or an older Worker with no answer", () => {
    const stamp = { ok: true as const, card, eventId: "e1", rewardEn: "A free drink", rewardAr: "مشروب مجاني", link: { token: "t", url: null } };
    expect(readConfirm({ stamp }, false, "Cafe").stamp).toMatchObject({ ok: true, card, eventId: "e1", reward: "A free drink", place: "Cafe" });
    expect(readConfirm({ stamp: { ok: false, error: "too_soon", nextStampAt: "2026-12-22T10:00:00.000Z" } }, false)).toEqual({ stamp: { ok: false, error: "too_soon", nextStampAt: "2026-12-22T10:00:00.000Z" } });
    expect(readConfirm({ already: { by: "Mona", guestCancelled: false } }, false)).toEqual({ already: { by: "Mona", guestCancelled: false } });
    expect(readConfirm(undefined, false)).toEqual({});
  });

  it("has its own words for every reason, in English and Arabic, with the time of the next stamp when there is one", () => {
    const other = [stampProblem("something_new", false), stampProblem("something_new", true)];
    for (const reason of REASONS) {
      expect(other).not.toContain(stampProblem(reason, false));
      expect(stampProblem(reason, true)).toMatch(/[\u0600-\u06ff]/);
      expect(other).not.toContain(stampProblem(reason, true));
    }
    expect(stampProblem("too_soon", false, "2026-12-22T10:00:00.000Z")).toMatch(/Next stamp from \d{1,2}:\d{2} [AP]M\./);
    expect(other[0]).toBe("Not stamped. Try again.");
  });

  it("offers Stamp again only where a tap can change the answer", () => {
    expect(REASONS.filter(canStampAgain)).toEqual(["no_number", "invalid_phone", "minimum_confirm_required", "undo_unavailable", "offline"]);
    expect(canStampAgain("stamp_failed")).toBe(true);
  });

  it("uses the Worker's own key for an order's stamp, so a tap after a lost answer gives no second one", () => {
    expect(orderStampKey("a-1")).toBe("order-a-1");
    expect(readFileSync(new URL("../../workers/phase1-foundation/src/domain/loyalty-confirm.ts", import.meta.url), "utf8")).toContain("(orderId: string) => `order-${orderId}`");
  });
});
