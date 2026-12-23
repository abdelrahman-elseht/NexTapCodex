import { describe, expect, it } from "vitest";
import { parseArabicName, parseProfileFields, phoneNumber, phoneNumbers } from "../../workers/phase1-foundation/src/bot/openrouter-parse";
// Covers the profile reader's parser (bot/openrouter-parse.ts): only the seven fixed fields (no tagline), names in their own script, phones as plain digits, everything cut to its limit.

describe("profile field parser", () => {
  it("keeps the fixed fields only, with names in their own script", () => {
    expect(parseProfileFields({ nameAr: "كافيه النيل", nameEn: "Nile Cafe", tagline: "  Coffee   and calm ", area: "Zamalek", address: "12 Nile St", hours: "9am-11pm", website: "https://x.test", rating: 5 }))
      .toEqual({ nameAr: "كافيه النيل", nameEn: "Nile Cafe", area: "Zamalek", address: "12 Nile St", hours: "9am-11pm" });
    expect(parseProfileFields({ nameAr: "Nile Cafe", nameEn: "كافيه", tagline: "Coffee and calm", area: "", phone: "none" })).toEqual({});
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
    expect(parseProfileFields({ area: "x".repeat(500), hours: "y".repeat(500) })).toMatchObject({ area: "x".repeat(80), hours: "y".repeat(160) });
  });

  it("reads a phone line that prints several numbers as each number, not as one too-long number that is dropped (the Instagram bio case)", () => {
    expect(phoneNumbers("0402235800 - 01555052166")).toEqual(["0402235800", "01555052166"]);
    expect(phoneNumbers("0402235800 / 01555052166")).toEqual(["0402235800", "01555052166"]);
    expect(phoneNumbers("0100 123 4567, 0122 000 1111")).toEqual(["01001234567", "01220001111"]);
    expect(phoneNumbers("٠١٠٠١٢٣٤٥٦٧ و ٠١٢٢٠٠٠١١١١")).toEqual(["01001234567", "01220001111"]);
    expect(phoneNumbers("01001234567\n01220001111\n01001234567")).toEqual(["01001234567", "01220001111"]);
    // one number with its own dashes and spaces stays one number
    expect(phoneNumbers("+20 100-123 4567")).toEqual(["+201001234567"]);
    expect(phoneNumbers("040-2235800")).toEqual(["0402235800"]);
    expect(phoneNumbers("call us")).toEqual([]);
    expect(phoneNumbers(undefined)).toEqual([]);
  });

  it("puts two printed numbers in the phone box and the WhatsApp box: the mobile is the WhatsApp one, a number named WhatsApp is, and one number stays the phone", () => {
    expect(parseProfileFields({ phone: "0402235800 - 01555052166" })).toEqual({ phone: "0402235800", whatsapp: "01555052166" });
    expect(parseProfileFields({ phone: "01555052166 / 0402235800" })).toEqual({ phone: "0402235800", whatsapp: "01555052166" });
    expect(parseProfileFields({ phone: "0402235800 / 0402235801" })).toEqual({ phone: "0402235800" });
    expect(parseProfileFields({ phone: "0402235800", whatsapp: "01555052166" })).toEqual({ phone: "0402235800", whatsapp: "01555052166" });
    expect(parseProfileFields({ phone: "01555052166" })).toEqual({ phone: "01555052166" });
    expect(parseProfileFields({ phone: "01555052166", whatsapp: "01555052166" })).toEqual({ phone: "01555052166", whatsapp: "01555052166" });
    expect(parseProfileFields({ whatsapp: "01555052166" })).toEqual({ whatsapp: "01555052166" });
  });

  it("takes the suggested Arabic name only when it is Arabic letters alone: the Latin name copied, mixed in or empty is no suggestion", () => {
    expect(parseArabicName({ name: " جريفين " })).toBe("جريفين");
    expect(parseArabicName({ name: "Griffin" })).toBeUndefined();
    expect(parseArabicName({ name: "جريفين Griffin" })).toBeUndefined();
    expect(parseArabicName({ name: "" })).toBeUndefined();
    expect(parseArabicName({ name: 5 })).toBeUndefined();
    expect(parseArabicName(null)).toBeUndefined();
    expect(parseArabicName({ name: "قهوتي ".repeat(40) })?.length).toBe(80);
  });
});
