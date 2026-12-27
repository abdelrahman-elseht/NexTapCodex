import { describe, expect, it } from "vitest";
import type { SetupPlan } from "@/apps/owner/screens/setup/flow";
import { reviewWith, starsOf } from "@/apps/owner/screens/setup/screens/place-reviews";
import { screenHolding } from "@/apps/owner/screens/setup/screens/ready-arrange";

const plan = (patch: Partial<SetupPlan> = {}): SetupPlan => ({ catalog: false, cart: false, offers: false, loyalty: false, ringing: false, staffExtras: false, waiterScan: false, ...patch });

describe("new setup: what customers say", () => {
  it("saves what was typed, without stray spaces", () => {
    expect(reviewWith(undefined, { rating: 4, quote: " Great coffee. ", author: " Sara H. " })).toEqual({ rating: "4", quote: "Great coffee.", author: "Sara H." });
  });

  it("keeps what the window does not show: the note, the translation and tenths of a star", () => {
    const before = { rating: "4.6", quote: "Old", author: "Karim A.", note: "Regular since 2023", i18n: { ar: { quote: "قديم" } } };
    expect(starsOf(before)).toBe(5);
    expect(reviewWith(before, { rating: 5, quote: "New", author: "Karim A." })).toEqual({ ...before, quote: "New" });
    expect(reviewWith(before, { rating: 3, quote: "Old", author: "Karim A." }).rating).toBe("3");
  });
});

describe("new setup: Change on a part of the finished page", () => {
  it("opens the screen that holds the part", () => {
    expect(screenHolding("about", plan())).toBe("place");
    expect(screenHolding("opening-hours", plan())).toBe("hours");
  });

  it("opens nothing for a part the plan has no screen for, or one with its own window", () => {
    expect(screenHolding("catalog-products", plan())).toBeNull();
    expect(screenHolding("catalog-products", plan({ catalog: true }))).toBe("prices");
    expect(screenHolding("update", plan())).toBeNull();
  });
});
