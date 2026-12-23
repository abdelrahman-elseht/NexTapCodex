// Covers the checkout details' text sizes on the customer page (owner, Dec 12: the fields felt too thin): the label at
// 12px and the typed value at 14px, the note at 12px. Excludes how the phone draws them, which needs a real phone.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("workers/phase1-foundation/public/profile-assets/site/site.css", "utf8");
const rule = (selector: string) => css.split("\n").filter((line) => line.trimStart().startsWith(`${selector} {`)).join("\n");

describe("checkout details text size", () => {
  it("labels at 12px, typed values and the table number at 14px, the note at 12px", () => {
    expect(rule(".cart-label")).toContain("font-size: var(--fs-small)");
    expect(rule(".cart-input")).toContain("var(--fs-body)");
    expect(rule(".cart-value")).toContain("var(--fs-body)");
    expect(rule(".cart-note")).toContain("var(--fs-small)");
  });
});
