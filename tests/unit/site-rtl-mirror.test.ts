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
    const brandBar = 'class="abs os-sb body-lg site-brand-name" style="left:20px; top:20.5px; width:350px; color:var(--white); text-align:left;"';
    expect(en).toContain(brandBar);
    expect(ar).toContain('class="abs os-sb body-lg site-brand-name" style="right:20px; top:20.5px; width:350px; color:var(--white); text-align:right;"');
    expect(en).toContain('<a class="qa" href="tel:');
    expect(en).toContain('style="left:0px;" aria-label="Call"');
    expect(ar).toContain('style="right:0px;" aria-label="اتصال"');
    expect(ar).toContain('style="right:144px;" aria-label="الاتجاهات"');
    expect(ar).not.toMatch(/style="left:\d/);
    expect(en).toContain('style="left:12px; top:137px; width:227px;"');
    expect(ar).toContain('style="right:12px; top:137px; width:227px;"');
  });

  it("mirrors the bottom tabs and keeps the English tab offsets", () => {
    expect(en).toContain('data-index="2" aria-label="Cart" style="left:260px;"');
    expect(ar).toContain('data-index="2" aria-label="السلة" style="right:260px;"');
    expect(ar).toContain('data-index="0" aria-label="الرئيسية" aria-current="page" style="right:0;"');
  });
});
