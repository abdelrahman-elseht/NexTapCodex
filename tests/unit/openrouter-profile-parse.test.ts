import { describe, expect, it } from "vitest";
import { parseProfileFields, phoneNumber } from "../../workers/phase1-foundation/src/bot/openrouter-parse";
// Covers the profile reader's parser (bot/openrouter-parse.ts): only the eight fixed fields, names in their own script, phones as plain digits, everything cut to its limit.

describe("profile field parser", () => {
  it("keeps the fixed fields only, with names in their own script", () => {
    expect(parseProfileFields({ nameAr: "كافيه النيل", nameEn: "Nile Cafe", tagline: "  Coffee   and calm ", area: "Zamalek", address: "12 Nile St", hours: "9am-11pm", website: "https://x.test", rating: 5 }))
      .toEqual({ nameAr: "كافيه النيل", nameEn: "Nile Cafe", tagline: "Coffee and calm", area: "Zamalek", address: "12 Nile St", hours: "9am-11pm" });
    expect(parseProfileFields({ nameAr: "Nile Cafe", nameEn: "كافيه", tagline: 5, area: "", phone: "none" })).toEqual({});
    expect(parseProfileFields("garbage")).toEqual({});
    expect(parseProfileFields(null)).toEqual({});
  });

  it("turns phones into plain digits and drops anything that is not a number", () => {
    expect(phoneNumber("+20 100-123 4567")).toBe("+201001234567");
    expect(phoneNumber("٠١٠٠١٢٣٤٥٦٧")).toBe("01001234567");
    expect(phoneNumber("12345")).toBeUndefined();
    expect(phoneNumber("call us")).toBeUndefined();
    expect(phoneNumber("0100+1234567")).toBeUndefined();
    expect(parseProfileFields({ phone: "0100 123 4567", whatsapp: "x" })).toEqual({ phone: "01001234567" });
  });

  it("cuts long values to their limits", () => {
    expect(parseProfileFields({ tagline: "x".repeat(500), hours: "y".repeat(500) })).toMatchObject({ tagline: "x".repeat(120), hours: "y".repeat(160) });
  });
});
