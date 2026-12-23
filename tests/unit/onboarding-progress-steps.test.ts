import { describe, expect, it } from "vitest";
import { currentStep, ONBOARDING_STEPS, progressBodySchema } from "../../workers/phase1-foundation/src/domain/onboarding-progress";
// The onboarding step list: a stored step from an earlier build reads as its successor, and the PUT body accepts only today's names.

describe("onboarding steps", () => {
  it("has the 14 steps, with the three checkpoints among them", () => {
    expect(ONBOARDING_STEPS).toHaveLength(14);
    for (const checkpoint of ["home_check", "catalog_check", "final_check"]) expect(ONBOARDING_STEPS).toContain(checkpoint);
  });

  it.each([["photos", "welcome"], ["contact", "quick"], ["page", "page"], ["final_check", "final_check"], ["nowhere", null], [3, null], [null, null]])("reads a stored %s as %s", (stored, expected) => {
    expect(currentStep(stored)).toBe(expected);
  });

  it("refuses a retired name in the PUT body, and more skipped entries than there are steps", () => {
    expect(progressBodySchema.safeParse({ step: "photos" }).success).toBe(false);
    expect(progressBodySchema.safeParse({ step: "page", skipped: ["contact"] }).success).toBe(false);
    expect(progressBodySchema.safeParse({ step: "page", skipped: [...ONBOARDING_STEPS] }).success).toBe(true);
    expect(progressBodySchema.safeParse({ step: "page", skipped: [...ONBOARDING_STEPS, "page"] }).success).toBe(false);
  });
});
