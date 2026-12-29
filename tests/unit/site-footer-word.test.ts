import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";

// The big footer word is clipped at its box, which is as wide as the letters and as high as they reach: Arabic hangs below the
// line and stands above it, so its box is taller, and the footer grows with it (site.css .footer). The measured fit in real fonts is a browser matter, not covered here.
const footer = (word: string, siteTemplateId = "classic", model = northsideDemoProfileAr) => {
  const html = renderSitePage({ ...model, labels: { footerWord: word } }, { siteTemplateId });
  const box = /<svg viewBox="0 (-\d+) (\d+) (\d+)" focusable="false"><text[^>]* textLength="(\d+)"/.exec(html)!;
  expect(box[4]).toBe(box[2]);   // the word is exactly as wide as its box, whatever the font
  return { box: `${box[1]} ${box[3]}` };
};

describe("the footer word's box", () => {
  it("fits a Latin word's capitals, a longer one drawn a little taller", () => {
    expect(footer("NORTHSIDE", "bunday", northsideDemoProfile)).toEqual({ box: "-91 92" });
    expect(footer("MONA")).toEqual({ box: "-72 73" });
  });

  it("gives an Arabic word room by its letters and marks", () => {
    expect(footer("شاي")).toEqual({ box: "-91 150" });   // ي hangs low at the end of a word
    expect(footer("بيت").box).toBe("-91 129");                       // and stays high in the middle of one
    expect(footer("قَهوة").box).toBe("-150 209");                     // a mark above, and و hangs wherever it is
    expect(footer("عِنَب").box).toBe("-150 234");                      // a kasra under a low letter
    expect(footer("شاي", "garden", northsideDemoProfile).box).toBe("-91 150");  // an Arabic word on an English page too
  });

  it("adds head room only for the face that piles letters upwards", () => {
    expect(footer("العجمي", "bunday").box).toBe("-196 255");
    expect(footer("دار البن", "bunday").box).toBe("-122 181");
    expect(footer("العجمي", "garden").box).toBe("-91 150");
  });
});

describe("the footer's room", () => {
  const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
  const css = readFileSync(new URL("site.css", site), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("grows with its lines and is cut by nothing, so an Arabic page's last line is whole", () => {
    const rule = /\n {2}\.footer \{([^}]*)\}/.exec(css)![1]!;
    expect(rule).toMatch(/\bmin-height: 232px;/);
    expect(rule).not.toMatch(/[^-]height:/);
    // the home page once pulled its footer 14px up under the bar, which cut a footer with a second row of icons
    expect(css).not.toMatch(/\.footer-host \{[^}]*margin-bottom/);
  });

  it("ends its last line above the open tab's bubble, which stands over the bar", () => {
    const space = Number(/--space-6: (\d+)px/.exec(css)![1]);
    expect(css).toMatch(/\n {2}\.footer \{[^}]*padding: var\(--space-6\) var\(--space-4\);/);
    const bubble = /<svg class="tab-bubble"[^>]*><circle cx="71\.6667" cy="(\d+)" r="(\d+)"[^>]*stroke-width="(\d+)"/.exec(renderSitePage(northsideDemoProfile))!.slice(1).map(Number);
    const top = Number(/\.tab-bubble \{[^}]*top: (\d+)px/.exec(css)![1]) + bubble[0]! - bubble[1]! - bubble[2]! / 2;
    const bar = Number(/\.tabbar-bar \{[^}]*top: (\d+)px/.exec(css)![1]);
    expect(space - (bar - top)).toBeGreaterThanOrEqual(8);
  });
});
