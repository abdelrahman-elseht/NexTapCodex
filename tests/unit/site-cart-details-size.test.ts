// Covers the checkout details' text sizes on the customer page (owner, Dec 12: the fields felt too thin): the label at
// 12px and the typed value at 14px. On the paper bill (Dec 28) the note is written at 14px too. Excludes how the phone draws them, which needs a real phone.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("workers/phase1-foundation/public/profile-assets/site/site.css", "utf8");
const rule = (selector: string) => css.split("\n").filter((line) => line.trimStart().startsWith(`${selector} {`)).join("\n");

describe("checkout details text size", () => {
  it("labels at 12px, typed values and the note at 14px, the table number as large as the bill's head", () => {
    expect(rule(".cart-desc, .cart-label")).toContain("var(--fs-small)");
    expect(rule(".cart-input")).toContain("var(--fs-body)");
    // the table number is written large beside the café's name, on the bill's head
    expect(rule(".bill-where")).toContain("var(--fs-price)");
    expect(rule(".table-number-input")).toContain("font: inherit");
    expect(rule(".cart-note")).toContain("var(--fs-body)");
  });
});
