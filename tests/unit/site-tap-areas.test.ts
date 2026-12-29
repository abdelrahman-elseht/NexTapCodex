// Job 7 product call 10 (Dec 16): the guest page's small controls keep their drawn size and take taps over at least
// 44px through an invisible layer (site.css "Tap areas"). Reads site.css: each control's drawn height plus its reach on
// both sides. Excludes how a phone draws and hit-tests them, which needs a browser.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("workers/phase1-foundation/public/profile-assets/site/site.css", "utf8");
const px = (name: string) => Number(new RegExp(`--${name}: (\\d+)px;`).exec(css)?.[1]);
const tapRule = css.split("\n").find((line) => line.includes("::before { content: \"\"; position: absolute; inset: var(--hit, -7px)"))!;
const relative = css.split("\n").find((line) => line.trimStart().startsWith(":is(.step-btn, .cart-qty-btn"))!;
const reach = (cls: string) => {
  const line = css.split("\n").find((l) => /^\s*[^{]+\{ --hit: -\d+px; \}$/.test(l) && (l.split("{")[0] ?? "").split(",").map((s) => s.trim()).includes(`.${cls}`));
  return line ? Number(/--hit: -(\d+)px/.exec(line)![1]) : 7;
};

describe("guest tap areas", () => {
  const drawn: Record<string, number> = {
    "cart-qty-btn": px("control-xs"), "step-btn": px("control-sm"), "sheet-close": px("control-close"), "wifi-copy": px("control-md"),
    "nx-code": px("control-md"), "so-drop": px("control-md"), "sg-forget": 28,
  };

  it.each(Object.keys(drawn))("%s takes taps over 44px or more", (cls) => {
    expect(tapRule).toContain(`.${cls}`);
    if (cls !== "sheet-close") expect(relative).toContain(`.${cls}`);
    expect((drawn[cls] ?? 0) + 2 * reach(cls)).toBeGreaterThanOrEqual(44);
  });

  it("a category's filter: its button, its Clear and each choice are 44px tall as drawn, with no gap that two could share", () => {
    const overlay = readFileSync("workers/phase1-foundation/public/profile-assets/site/site-overlay.css", "utf8");
    expect(overlay).toMatch(/\.sift-btn \{[^}]*height: 44px/);
    expect(overlay).toMatch(/\.sift \.text-link \{[^}]*min-height: 44px/);
    expect(overlay).toMatch(/\.sift-pills \{[^}]*gap: 0 18px/);
    expect(css).toMatch(/\.sel-row \{\s*min-height: 44px/);
  });
});
