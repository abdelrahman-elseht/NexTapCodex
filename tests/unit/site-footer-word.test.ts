import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";

// The big footer word is clipped at its box. Latin capitals fill the plain box; Arabic reaches below and above it, so it gets a
// taller box, and the footer grows with it (site.css .footer). The measured fit in real fonts is a browser matter, not covered here.
const footer = (word: string, siteTemplateId = "classic", model = northsideDemoProfileAr) => {
  const html = renderSitePage({ ...model, labels: { footerWord: word } }, { siteTemplateId });
  return { box: /<svg viewBox="([^"]+)" focusable="false">\s*<text /.exec(html)?.[1] };
};

describe("the footer word's box", () => {
  it("leaves a Latin word as it was", () => {
    expect(footer("NORTHSIDE", "bunday", northsideDemoProfile)).toEqual({ box: "0 0 1000 152" });
    expect(footer("MONA")).toEqual({ box: "0 0 1000 152" });
  });

  it("gives an Arabic word room by its letters and marks", () => {
    expect(footer("شاي")).toEqual({ box: "0 -45 1000 320" });   // ي hangs low at the end of a word
    expect(footer("بيت").box).toBe("0 -45 1000 275");                       // and stays high in the middle of one
    expect(footer("قَهوة").box).toBe("0 -170 1000 445");                     // a mark above, and و hangs wherever it is
    expect(footer("عِنَب").box).toBe("0 -170 1000 500");                      // a kasra under a low letter
    expect(footer("شاي", "garden", northsideDemoProfile).box).toBe("0 -45 1000 320");  // an Arabic word on an English page too
  });

  it("adds head room only for the face that piles letters upwards", () => {
    expect(footer("العجمي", "bunday").box).toBe("0 -270 1000 545");
    expect(footer("دار البن", "bunday").box).toBe("0 -110 1000 385");
    expect(footer("العجمي", "garden").box).toBe("0 -45 1000 320");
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
