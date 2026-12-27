import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";

// The big footer word is clipped at its box. Latin capitals fill the plain box; Arabic reaches below and above it, so it gets a
// taller box and its footer grows (.footer-tall). The measured fit in real fonts is a browser matter, not covered here.
const footer = (word: string, siteTemplateId = "classic", model = northsideDemoProfileAr) => {
  const html = renderSitePage({ ...model, labels: { footerWord: word } }, { siteTemplateId });
  return { box: /<svg viewBox="([^"]+)" focusable="false">\s*<text /.exec(html)?.[1], tall: html.includes('<footer class="footer footer-tall">') };
};

describe("the footer word's box", () => {
  it("leaves a Latin word as it was", () => {
    expect(footer("NORTHSIDE", "bunday", northsideDemoProfile)).toEqual({ box: "0 0 1000 152", tall: false });
    expect(footer("MONA")).toEqual({ box: "0 0 1000 152", tall: false });
  });

  it("gives an Arabic word room by its letters and marks", () => {
    expect(footer("شاي")).toEqual({ box: "0 -45 1000 320", tall: true });   // ي hangs low at the end of a word
    expect(footer("بيت").box).toBe("0 -45 1000 275");                       // and stays high in the middle of one
    expect(footer("قَهوة").box).toBe("0 -170 1000 445");                     // a mark above, and و hangs wherever it is
    expect(footer("عِنَب").box).toBe("0 -170 1000 500");                      // a kasra under a low letter
    expect(footer("شاي", "garden", northsideDemoProfile).tall).toBe(true);  // an Arabic word on an English page too
  });

  it("adds head room only for the face that piles letters upwards", () => {
    expect(footer("العجمي", "bunday").box).toBe("0 -270 1000 545");
    expect(footer("دار البن", "bunday").box).toBe("0 -110 1000 385");
    expect(footer("العجمي", "garden").box).toBe("0 -45 1000 320");
  });
});
