import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";

// Arabic (RTL) page: the same markup with dir=rtl, Tajawal, Arabic copy, and inline offsets mirrored to the right edge.
// The English page must keep its prototype offsets (left:) byte for byte.
describe("site page RTL mirroring", () => {
  const en = renderSitePage(northsideDemoProfile, { catalog: null });
  const ar = renderSitePage(northsideDemoProfileAr, { catalog: null });

  it("renders the Arabic document as RTL and loads the RTL stylesheet", () => {
    expect(ar).toContain('<html lang="ar" dir="rtl"');
    expect(ar).toContain("/profile-assets/site/site-rtl.css");
    expect(ar).toContain("إضافة إلى جهات الاتصال");
    expect(ar).toContain("احجز الآن");
  });

  it("keeps the English document left-to-right with no RTL stylesheet", () => {
    expect(en).toContain('<html lang="en"');
    expect(en).not.toContain('dir="rtl"');
    expect(en).not.toContain("site-rtl.css");
  });

  it("mirrors the inline offsets on Arabic pages and keeps the English ones", () => {
    const brandBar = 'dir="auto" class="abs os-sb body-lg site-brand-name" style="left:16px; top:20.5px; width:358px; color:var(--white); text-align:left;"';
    expect(en).toContain(brandBar);
    expect(ar).toContain('dir="auto" class="abs os-sb body-lg site-brand-name" style="right:16px; top:20.5px; width:358px; color:var(--white); text-align:right;"');
    expect(en).toContain('<a class="qa" href="tel:');
    // the quick row is laid out by the style sheet, so it follows the page's direction with no offsets of its own
    expect(en).toContain('<div class="qa-row qa-flow"><a class="qa" href="tel:');
    expect(ar).toContain('aria-label="اتصال"');
    expect(ar).toContain('aria-label="الاتجاهات"');
  });

  // Top picks shows the pick cards only without live offers (the demo has live offers, so its band is the offers carousel).
  it("keeps the bottom tabs in English order on Arabic pages (nav is not mirrored)", () => {
    expect(en).toContain('data-index="2" aria-label="Cart" style="left:260px;"');
    expect(ar).toContain('data-index="2" aria-label="السلة" style="left:260px;"');
    expect(ar).toContain('data-index="0" aria-label="الرئيسية" aria-current="page" style="left:0;"');
  });

  // A track wider than the bar starts at the right edge of an RTL box, so the loop showed an empty stretch on the right.
  it("keeps the announcement loop unbroken and each Arabic message readable", () => {
    const css = readFileSync(resolve("workers/phase1-foundation/public/profile-assets/site/site.css"), "utf8");
    expect(css).toMatch(/\.tape \{[^}]*direction: ltr;/);
    // the dot keeps its gap from an Arabic message too (the item reads in its own direction)
    expect(css).toMatch(/\.tape__item::after \{[^}]*margin-inline-start: var\(--tape-gap\)/);
    // with reduced motion the still message sits at the page's start, and a long one is cut at its end, not its start
    expect(ar).toContain('<div class="tape__track" dir="rtl">');
    expect(en).toContain('<div class="tape__track" dir="ltr">');
    expect(css).toMatch(/\.tape__group \{ padding: 0 var\(--space-4\); min-width: 0; flex-shrink: 1; \}/);
  });

  // Arabic faces set digits high in a 1em line: they were cut off in the rolling window and sat above "ج.م", and every
  // other price had "ج.م" raised. The drawn result is checked in a browser; this holds the parts that make it.
  it("keeps Arabic rolling digits whole and level with their currency", () => {
    const rtl = readFileSync(resolve("workers/phase1-foundation/public/profile-assets/site/site-rtl.css"), "utf8");
    const flow = readFileSync(resolve("workers/phase1-foundation/public/profile-assets/site/flow-number.js"), "utf8");
    const rule = /html\[dir=rtl\] flow-number\{([^}]*)\}/.exec(rtl)?.[1] ?? "";
    const dip = /--flow-dip:([\d.]+)em/.exec(rule)?.[1];
    expect(dip).toBeDefined();
    expect(rule).toContain(`translate:0 -${dip}em`); // raised by as much as the digits are lowered
    expect(rule).toContain("--flow-drop:0;");
    // layout containment puts the baseline at the box's bottom; the joiner gives the digits' baseline in any face
    expect(rule).toContain("contain:style;line-height:1em;--flow-base:\"\\200C\"");
    expect(flow).toContain("translate:0 var(--flow-dip)");
    expect(flow).toContain("content:var(--flow-base)");
    expect(rtl).not.toMatch(/\.cur\b[^}]*vertical-align/);
  });
});
