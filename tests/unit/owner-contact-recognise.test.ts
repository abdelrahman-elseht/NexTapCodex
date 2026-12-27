// Owns how the add box reads what an owner types or pastes, and what text becomes under a picked icon.
import { describe, expect, it } from "vitest";
import { recognise, valueFor } from "../../apps/owner/screens/live-editor/contact/recognise";

describe("what the add box reads", () => {
  it.each([
    ["0100 000 0000", "mobile", "01000000000"],
    ["٠١٠٠٠٠٠٠٠٠٠", "mobile", "01000000000"],
    ["+20 100 000 0000", "mobile", "01000000000"],
    ["00201000000000", "mobile", "01000000000"],
    ["02 2000 0000", "landline", "0220000000"],
    ["19000", "landline", "19000"],
    ["hello@northside.example", "email", "hello@northside.example"],
    ["northside@instapay", "instapay", "northside@instapay"],
    ["github.com/northside", "github", "https://github.com/northside"],
    ["https://wa.me/201000000000", "whatsapp", "01000000000"],
    ["https://maps.app.goo.gl/abc123", "location", "https://maps.app.goo.gl/abc123"],
    ["https://g.page/r/abc/review", "google-reviews", "https://g.page/r/abc/review"],
    ["northside.example", "website", "https://northside.example/"],
    ["northside.example/menu.pdf", "link", "https://northside.example/menu.pdf"],
  ])("%s", (typed, kind, value) => {
    expect(recognise(typed)).toMatchObject({ kind, value });
  });

  it("keeps the account name of a social link", () => {
    expect(recognise("instagram.com/northside")?.handle).toBe("@northside");
    expect(recognise("@northside")).toMatchObject({ kind: "instagram", handle: "@northside" });
    expect(recognise("https://www.linkedin.com/company/northside")?.handle).toBe("northside");
    expect(recognise("https://instagram.com/p/abc")?.handle).toBeUndefined();
  });

  it("takes no number of only zeros, and no country code that starts with 0", () => {
    for (const typed of ["0000000000", "00000000", "+0000000000", "00 000 000 00"]) {
      expect(recognise(typed)).toBeNull();
      expect(valueFor("whatsapp", typed)).toEqual({ problem: "number" });
    }
  });

  it("says nothing about half a number or a plain word", () => {
    for (const typed of ["", "01", "0100", "northside", "javascript:alert(1)"]) expect(recognise(typed)).toBeNull();
  });
});

describe("text under a picked icon", () => {
  it("builds a profile address from an account name", () => {
    expect(valueFor("tiktok", "northside")).toMatchObject({ value: "https://tiktok.com/@northside", handle: "@northside" });
    expect(valueFor("telegram", "01000000000")).toMatchObject({ value: "https://t.me/+201000000000" });
  });

  it("takes only an Egyptian mobile for a wallet", () => {
    expect(valueFor("orange-cash", "0120 000 0000")).toMatchObject({ value: "01200000000" });
    expect(valueFor("vodafone-cash", "02 2000 0000")).toEqual({ problem: "mobile" });
  });

  it("refuses text that is not the kind", () => {
    expect(valueFor("email", "northside")).toEqual({ problem: "email" });
    expect(valueFor("website", "not a link")).toEqual({ problem: "link" });
    expect(valueFor("mobile", "abc")).toEqual({ problem: "number" });
  });
});
