import { describe, expect, it } from "vitest";
import { cardPhone, cardToken, cardTokenKey, cardTokenValid, hashPin, loyaltyCardSecret, loyaltyPhoneSecret, normalizePhone, normalizePin, phoneKey, verifyPin } from "../../workers/phase1-foundation/src/domain/loyalty-keys";

describe("loyalty phone keys", () => {
  it("gives every way of typing an Egyptian mobile number the same canonical form", () => {
    for (const typed of ["01012345678", "010 1234 5678", "+201012345678", "+20 101 234 5678", "00201012345678", "201012345678", "+20 01012345678", "٠١٠١٢٣٤٥٦٧٨", "۰۱۰۱۲۳۴۵۶۷۸", "(010) 1234-5678",
      // without the leading 0, with "(+20)", and as copied from WhatsApp on an Arabic phone (direction marks, non-breaking hyphen)
      "1012345678", "10 1234 5678", "(+20) 10 1234 5678", "\u202a+20 10 1234 5678\u202c", "\u200e010\u20111234\u20115678"]) {
      expect(normalizePhone(typed), typed).toBe("01012345678");
    }
  });

  it("keeps other countries as international digits and refuses what is not a phone number", () => {
    expect(normalizePhone("+44 7700 900123")).toBe("447700900123");
    expect(normalizePhone("0044 7700 900123")).toBe("447700900123");
    for (const bad of ["", "123", "abc01012345678", "0101234567890123456", "010+1234567", "(010)+1234567", "01012345678; DROP"]) expect(normalizePhone(bad), bad).toBeNull();
  });

  it("refuses a mistyped Egyptian number as a new card, but still reads it for an old one", () => {
    for (const typo of ["0115002003", "010123456789", "20115002003", "2001150020030"]) {
      expect(cardPhone(typo), typo).toBeNull();
      expect(normalizePhone(typo), typo).toBe(typo);
    }
    expect(cardPhone("+20 101 234 5678")).toBe("01012345678");
    expect(cardPhone("201012345678")).toBe("01012345678");
    for (const typo of ["20 11 5002 003", "+20 11 5002 003"]) expect(cardPhone(typo), typo).toBeNull();
    // a Cairo landline written with the country code is not a mistyped mobile
    expect(cardPhone("20 2 2345 6789")).toBe("20223456789");
    expect(cardPhone("10 1234 5678")).toBe("01012345678");
    expect(cardPhone("+44 7700 900123")).toBe("447700900123");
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

  it("signs card tokens per business so a guest's link needs no stored row and cannot be guessed or moved", async () => {
    const secret = loyaltyCardSecret({ APP_ENV: "local" });
    const key = await phoneKey(loyaltyPhoneSecret({ APP_ENV: "local" }), "business-a", "01012345678");
    const token = await cardToken(secret, "business-a", key);
    expect(token).toMatch(/^[A-Za-z0-9_-]{64}$/);
    expect(await cardToken(secret, "business-a", key)).toBe(token);
    expect(cardTokenKey(token)).toBe(key);
    expect(await cardTokenValid(secret, "business-a", token)).toBe(true);
    // Another business, another secret, a changed character or a wrong length is refused.
    expect(await cardTokenValid(secret, "business-b", token)).toBe(false);
    expect(await cardTokenValid("y".repeat(32), "business-a", token)).toBe(false);
    const flipped = token.slice(0, 50) + (token[50] === "A" ? "B" : "A") + token.slice(51);
    expect(await cardTokenValid(secret, "business-a", flipped)).toBe(false);
    for (const bad of ["", "x".repeat(43), token + "A", token.slice(0, 63) + "*"]) {
      expect(cardTokenKey(bad), bad).toBeNull();
      expect(await cardTokenValid(secret, "business-a", bad), bad).toBe(false);
    }
    // A separate card key can be set (to switch every link off after a leak); without one the phone key is used.
    expect(loyaltyCardSecret({ APP_ENV: "staging", LOYALTY_PHONE_KEY: "x".repeat(32) })).toBe("x".repeat(32));
    expect(loyaltyCardSecret({ APP_ENV: "staging", LOYALTY_PHONE_KEY: "x".repeat(32), LOYALTY_CARD_KEY: "z".repeat(32) })).toBe("z".repeat(32));
  });
});
