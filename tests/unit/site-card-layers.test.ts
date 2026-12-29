// A menu photo has a layer of its own (it drifts with the scroll). Safari drew it over its card's words, sticker and +
// while a page or a row slid (owner, Dec 29). Reads site-overlay.css: the photo lies at the bottom of its card, below all
// of them, and an offer's photo has no layer. Excludes how Safari draws it, which needs Safari's engine.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync("workers/phase1-foundation/public/profile-assets/site/site-overlay.css", "utf8");

it("keeps a menu photo below its card's words, sticker and +", () => {
  const photo = ".product:not(.is-offer) > .pc > img.product-photo";
  const line = (start: string) => css.split("\n").find((l) => l.startsWith(start));
  expect(line(".product { z-index")).toBe(".product { z-index: 0; }");
  expect(line(`${photo} {`)).toContain("z-index: -1");
  // a colour on the card itself would cover a photo that lies below it
  expect(line(".product:not(.is-offer, .no-photo) > .pc {")).toContain("background: none");
  expect(line(".section, .section::before")).toContain(`${photo} { will-change: transform; }`);
});
