import { describe, expect, it } from "vitest";
import { ringCopy } from "@/apps/owner/counter-ring/copy";
import { mediaDetails } from "@/apps/owner/screens/media";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";
import { arCount, enCount } from "@/apps/shared/plural";
import { planSavedText } from "@/apps/staff/features/plan-tier";
import { batchCreatedLabel, cardsCountLabel } from "@/apps/staff/features/staff-wording";

const orders = ["طلب واحد", "طلبان", "طلبات", "طلبًا"] as const;

describe("counts read correctly", () => {
  it("uses the singular for one in English", () => {
    expect([0, 1, 2].map((n) => enCount(n, "order"))).toEqual(["0 orders", "1 order", "2 orders"]);
    expect(enCount(1, "branch", "branches")).toBe("1 branch");
  });

  it("uses the four Arabic forms: one, two, 3 to 10, 11 and more", () => {
    expect([1, 2, 3, 10, 11, 40].map((n) => arCount(n, orders))).toEqual(["طلب واحد", "طلبان", "3 طلبات", "10 طلبات", "11 طلبًا", "40 طلبًا"]);
    expect(arCount(0, orders)).toBe("0 طلبات");
  });

  it("applies them where the apps count things", () => {
    expect(cardsCountLabel(1, "en")).toBe("1 card");
    expect(batchCreatedLabel("B-1", 2, "ar")).toContain("بطاقتان");
    expect(mediaDetails({ byteLength: 10, referencesCount: 2 }, "ar")).toContain("مكانين");
    expect(planSavedText([{ republished: true }], false)).toBe("Plan updated. 1 of 1 live page republished.");
    expect(ringCopy.ar.orders(2)).toBe("طلبان جديدان");
    expect(copyFor("en").media.count(1)).toBe("1 photo");
    expect(copyFor("en").offers.days(1)).toBe("1 day");
    expect(copyFor("en").options.appliesTo(1)).toBe("Added to 1 item");
    expect(copyFor("ar").offers.days(3)).toBe("3 أيام");
    expect(copyFor("ar").offers.days(12)).toBe("12 يوم");
  });
});
