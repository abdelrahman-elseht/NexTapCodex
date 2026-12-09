import { describe, expect, it } from "vitest";
import { validateProfileRatings, validatePublishableProfile } from "../../workers/phase1-foundation/src/domain/profile-validation";

describe("profile validation", () => {
  it("allows partial drafts while reporting publish requirements by section", () => {
    expect(() => validatePublishableProfile({ businessName: "Cafe" })).toThrow(expect.objectContaining({
      code: "profile_view_invalid", status: 422, details: { missing: ["contact-actions"] },
    }));
    expect(() => validatePublishableProfile({ contact: { phone: "+15551234567" } })).toThrow(expect.objectContaining({
      code: "profile_view_invalid", details: { missing: ["profile-hero"] },
    }));
    expect(() => validatePublishableProfile({ businessName: "Cafe", contact: { whatsapp: "https://wa.me/15551234567" } })).not.toThrow();
  });

  it("accepts one-decimal summary and testimonial ratings", () => {
    expect(() => validateProfileRatings({ rating: "4.9", testimonials: [{ rating: "4.8" }] })).not.toThrow();
    expect(() => validateProfileRatings({ rating: "4.95" })).toThrow(expect.objectContaining({ code: "invalid_profile_rating" }));
  });
});
