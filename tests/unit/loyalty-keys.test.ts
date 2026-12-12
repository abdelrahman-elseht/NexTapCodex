import { describe, expect, it } from "vitest";
import { hashPin, loyaltyPhoneSecret, normalizePhone, normalizePin, phoneKey, verifyPin } from "../../workers/phase1-foundation/src/domain/loyalty-keys";

describe("loyalty phone keys", () => {
  it("gives every way of typing an Egyptian mobile number the same canonical form", () => {
    for (const typed of ["01012345678", "010 1234 5678", "+201012345678", "+20 101 234 5678", "00201012345678", "201012345678", "+20 01012345678", "٠١٠١٢٣٤٥٦٧٨", "۰۱۰۱۲۳۴۵۶۷۸", "(010) 1234-5678"]) {
      expect(normalizePhone(typed), typed).toBe("01012345678");
    }
  });

  it("keeps other countries as international digits and refuses what is not a phone number", () => {
    expect(normalizePhone("+44 7700 900123")).toBe("447700900123");
    expect(normalizePhone("0044 7700 900123")).toBe("447700900123");
    for (const bad of ["", "123", "abc01012345678", "0101234567890123456", "010+1234567", "01012345678; DROP"]) expect(normalizePhone(bad), bad).toBeNull();
  });

  it("hashes per business, and needs a real secret outside local runs", async () => {
    const secret = loyaltyPhoneSecret({ APP_ENV: "local" });
    const a = await phoneKey(secret, "business-a", "01012345678");
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(a).not.toContain("01012345678");
    expect(await phoneKey(secret, "business-b", "01012345678")).not.toBe(a);
    expect(() => loyaltyPhoneSecret({ APP_ENV: "staging" })).toThrow("loyalty_not_configured");
    expect(loyaltyPhoneSecret({ APP_ENV: "staging", LOYALTY_PHONE_KEY: "x".repeat(32) })).toBe("x".repeat(32));
  });

  it("checks 4 to 6 digit PINs against a salted hash", async () => {
    expect(normalizePin("١٢٣٤")).toBe("1234");
    expect(normalizePin("123")).toBeNull();
    expect(normalizePin("1234567")).toBeNull();
    const { salt, hash } = await hashPin("4821");
    expect(salt).toHaveLength(32);
    expect(hash).toHaveLength(64);
    expect(await verifyPin("4821", salt, hash)).toBe(true);
    expect(await verifyPin("4822", salt, hash)).toBe(false);
    expect((await hashPin("4821")).hash).not.toBe(hash);
  });
});
