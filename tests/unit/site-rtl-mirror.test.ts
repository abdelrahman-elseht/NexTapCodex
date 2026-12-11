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
    const brandBar = 'dir="auto" class="abs os-sb body-lg site-brand-name" style="left:20px; top:20.5px; width:350px; color:var(--white); text-align:left;"';
    expect(en).toContain(brandBar);
    expect(ar).toContain('dir="auto" class="abs os-sb body-lg site-brand-name" style="right:20px; top:20.5px; width:350px; color:var(--white); text-align:right;"');
    expect(en).toContain('<a class="qa" href="tel:');
    expect(en).toContain('style="left:0px;" aria-label="Call"');
    expect(ar).toContain('style="right:0px;" aria-label="اتصال"');
    expect(ar).toContain('style="right:144px;" aria-label="الاتجاهات"');
  });

  // Top picks shows the pick cards only without live offers (the demo has live offers, so its band is the offers carousel).
  it("mirrors the Top picks card offsets on pages without live offers", () => {
    // exactOptionalPropertyTypes: drop the key rather than assign undefined
    const withoutLiveOffers = <T extends object>(profile: T): T =>
      Object.fromEntries(Object.entries(profile).filter(([key]) => key !== "liveOffers")) as T;
    const enNoOffers = renderSitePage(withoutLiveOffers(northsideDemoProfile), { catalog: null });
    const arNoOffers = renderSitePage(withoutLiveOffers(northsideDemoProfileAr), { catalog: null });
    expect(enNoOffers).toContain('style="left:12px; top:137px; width:227px;"');
    expect(arNoOffers).toContain('style="right:12px; top:137px; width:227px;"');
  });

  it("keeps the bottom tabs in English order on Arabic pages (nav is not mirrored)", () => {
    expect(en).toContain('data-index="2" aria-label="Cart" style="left:260px;"');
    expect(ar).toContain('data-index="2" aria-label="السلة" style="left:260px;"');
    expect(ar).toContain('data-index="0" aria-label="الرئيسية" aria-current="page" style="left:0;"');
  });
});
