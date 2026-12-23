import { describe, expect, it } from "vitest";
import { tidyLeadValue } from "@/workers/phase1-foundation/src/domain/owner-features";

// The Wi-Fi form rules the page applies (site/windows.js), checked again on the server before a lead is stored.
describe("Wi-Fi lead values", () => {
  const phone = { name: "phone", type: "phone" };
  const email = { name: "email", type: "email" };
  const insta = { name: "field_2", type: "text", label: "Instagram link (optional)" };

  it("takes Egyptian mobiles in Latin or Arabic-Indic digits, with spaces or +20, and stores 01XXXXXXXXX", () => {
    expect(tidyLeadValue(phone, "010 1234 5678")).toBe("01012345678");
    expect(tidyLeadValue(phone, "٠١٠١٢٣٤٥٦٧٨")).toBe("01012345678");
    expect(tidyLeadValue(phone, "+20 101 234 5678")).toBe("01012345678");
    expect(tidyLeadValue(phone, "0101234567")).toBeNull();
    expect(tidyLeadValue(phone, "02012345678")).toBeNull();
  });

  it("needs an email with a domain", () => {
    expect(tidyLeadValue(email, " a@example.com ")).toBe("a@example.com");
    expect(tidyLeadValue(email, "a@example")).toBeNull();
    expect(tidyLeadValue(email, "a@.com")).toBeNull();
  });

  it("takes an Instagram link or @username and stores the link; other sites are refused", () => {
    expect(tidyLeadValue(insta, "@north.side")).toBe("https://instagram.com/north.side");
    expect(tidyLeadValue(insta, "https://www.instagram.com/northside/?hl=en")).toBe("https://instagram.com/northside");
    expect(tidyLeadValue(insta, "instagram.com/northside")).toBe("https://instagram.com/northside");
    expect(tidyLeadValue(insta, "facebook.com/northside")).toBeNull();
    expect(tidyLeadValue(insta, "facebook.com")).toBeNull();
    expect(tidyLeadValue(insta, "instagram.com/p/abc123")).toBeNull();
  });
});
