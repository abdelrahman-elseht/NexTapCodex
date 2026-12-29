// Font isolation of the guest page templates: each of the 36 template pages with faces of its own (English and Arabic) names
// only its own heading and body-family font files and links none of the page's default font sheet; classic and plum keep the default
// faces and no template font.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { siteTemplates, type SiteTemplate } from "../../workers/phase1-foundation/src/domain/site-templates";
import { siteTemplateBodyFonts } from "../../workers/phase1-foundation/src/domain/site-template-body-fonts";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { siteTemplateMarkup } from "../../workers/phase1-foundation/src/profile-ui/site/site-template";

const templateFont = /\/profile-assets\/fonts\/templates\/([A-Za-z0-9._-]+\.woff2)/g;
const defaultFont = /fonts\.css|\/open-sans-|\/poppins-|\/tajawal-|\/profile-assets\/site\/fonts\//i;
const nonClassic = siteTemplates.filter((template) => template.latin);

const allTemplateFiles = new Set<string>();
for (const template of siteTemplates) {
  if (template.latin) allTemplateFiles.add(template.latin.file);
  if (template.arabic) allTemplateFiles.add(template.arabic.file);
  if (template.body) for (const part of [siteTemplateBodyFonts[template.body].latin, siteTemplateBodyFonts[template.body].arabic]) for (const file of Object.values(part.files)) allTemplateFiles.add(file);
}

/** The files a template's page of one language may name: the heading face (Latin for the intro, and the Arabic one on an Arabic page) and its body family. */
function ownFiles(template: SiteTemplate, language: "en" | "ar"): string[] {
  const body = siteTemplateBodyFonts[template.body!];
  return language === "en"
    ? [template.latin!.file, body.latin.files[400], body.latin.files[600]]
    : [template.latin!.file, ...(template.arabic ? [template.arabic.file] : []), body.arabic.files[400], body.arabic.files[600]];
}
const filesIn = (html: string) => new Set([...html.matchAll(templateFont)].map((match) => match[1]!));
const page = (template: SiteTemplate, language: "en" | "ar") => renderSitePage(language === "ar" ? northsideDemoProfileAr : northsideDemoProfile, { siteTemplateId: template.id });

describe("guest site template fonts", () => {
  it("names every catalog font file with its content hash, on disk and cached as immutable", () => {
    expect(allTemplateFiles.size).toBeGreaterThanOrEqual(70);
    const publicRoot = "workers/phase1-foundation/public";
    const headers = readFileSync(`${publicRoot}/_headers`, "utf8");
    for (const file of allTemplateFiles) {
      expect(file, file).toMatch(/\.[a-f0-9]{16}\.woff2$/);
      expect(existsSync(`${publicRoot}/profile-assets/fonts/templates/${file}`), `${file} on disk`).toBe(true);
      expect(headers, `${file} in _headers`).toContain(`/profile-assets/fonts/templates/${file}\n  Cache-Control: public, max-age=31536000, immutable`);
    }
  });

  for (const language of ["en", "ar"] as const) {
    it(`loads only its own heading and body fonts on each template's ${language} page`, () => {
      for (const template of nonClassic) {
        const html = page(template, language);
        const expected = ownFiles(template, language).sort();
        const found = [...filesIn(html)].sort();
        expect(found, `${template.id} ${language}`).toEqual(expected);
        // every file is both preloaded and declared in a face
        for (const file of expected) {
          expect(html.includes(`rel="preload" href="/profile-assets/fonts/templates/${file}"`), `${template.id}: preload ${file}`).toBe(true);
          expect(html.includes(`src:url(/profile-assets/fonts/templates/${file})`), `${template.id}: face ${file}`).toBe(true);
        }
        // no other template's or body family's file, and none of the page's default font sheet
        for (const other of allTemplateFiles) if (!expected.includes(other)) expect(html.includes(other), `${template.id} ${language} must not name ${other}`).toBe(false);
        expect(defaultFont.test(html.replace(templateFont, "")), `${template.id} ${language}: default font sheet`).toBe(false);
      }
    });
  }

  it("keeps classic on the page's own font sheet with no template font", () => {
    const english = renderSitePage(northsideDemoProfile, { siteTemplateId: "classic" });
    const arabic = renderSitePage(northsideDemoProfileAr, { siteTemplateId: "classic" });
    expect(english).not.toContain("/profile-assets/fonts/templates/");
    expect(arabic).not.toContain("/profile-assets/fonts/templates/");
    expect(english).toContain("/profile-assets/site/fonts/fonts.css");
    expect(english).toContain("open-sans-basic-400.woff2");
    expect(arabic).toContain("tajawal-400-500");
    expect(renderSitePage(northsideDemoProfile)).toBe(english);
  });

  it("gives plum the page's own fonts, sizes and intro, as classic has them, in its own colours", () => {
    const plum = siteTemplates.find((item) => item.id === "plum")!;
    expect(siteTemplates.filter((template) => !template.latin).map((template) => template.id)).toEqual(["classic", "plum"]);
    for (const [profile, editor] of [[northsideDemoProfile, false], [northsideDemoProfile, true], [northsideDemoProfileAr, false]] as const) {
      const html = renderSitePage(profile, { siteTemplateId: "plum", editor });
      const classic = renderSitePage(profile, { siteTemplateId: "classic", editor });
      const fonts = (page: string) => [...page.matchAll(/<link[^>]*(?:woff2|fonts\.css)[^>]*>/g)].map((match) => match[0]);
      expect(fonts(html).length).toBeGreaterThan(0);
      expect(fonts(html)).toEqual(fonts(classic));
      expect(html).not.toContain("/profile-assets/fonts/templates/");
      expect(html).not.toContain("--t-section");
      for (const [name, value] of Object.entries(plum.tokens)) expect(html, name).toContain(`${name}:${value}`);
    }
  });

  it("keeps the owner preview on the template's fonts too", () => {
    const template = siteTemplates.find((item) => item.id === "ember")!;
    const html = renderSitePage(northsideDemoProfile, { siteTemplateId: template.id, editor: true });
    expect([...filesIn(html)].sort()).toEqual(ownFiles(template, "en").sort());
    expect(html).not.toContain("fonts.css");
  });

  it("draws every trim line and fits the intro of each template as the mockup does", () => {
    for (const template of nonClassic) {
      const markup = siteTemplateMarkup(template.id, "en");
      if (template.touches.strip) expect(markup.style, `${template.id} strip`).toContain(`.update{background:`);
      else expect(markup.style, `${template.id} no strip`).not.toContain(".update{background:");
      if (template.touches.caps) expect(markup.style, `${template.id} caps`).toContain("text-transform:uppercase");
      if (template.intro.scale < 1) expect(markup.introStyle).toContain(`calc(var(--fs) * ${template.intro.scale})`);
      else expect(markup.introStyle).not.toContain("calc(var(--fs)");
      for (const [index, column] of ["hundreds", "tens", "ones"].entries()) {
        if (template.intro.digits) expect(markup.introStyle).toContain(`.pl-${column} .pl-rows i:not(:nth-last-child(-n+2)){transform:translateX(${template.intro.digits[index]}em)}`);
      }
      // the fit sets sizes and offsets only: no timing, delay or keyframe
      expect(markup.introStyle).not.toMatch(/animation|@keyframes|transition|delay/);
      expect(markup.style).toContain("--t-section:22px");
    }
    expect(new Set(nonClassic.flatMap((template) => template.touches.strip ?? []))).toEqual(new Set(["stripes", "checker", "rule", "ticket", "tape", "zigzag", "scallop", "wave", "drip", "dots"]));
  });

  it("uses the page's plain face for labels of the script and plain-label templates and the label cut for the others", () => {
    for (const template of nonClassic) {
      const style = siteTemplateMarkup(template.id, "en").style;
      const plain = template.touches.scriptFont === 1 || template.uiPlain === true;
      expect(style.includes("'NexTapUi'"), `${template.id} label cut`).toBe(Boolean(template.ui) && !plain);
      expect(siteTemplateMarkup(template.id, "en").fontStyle.includes("font-family:'NexTapUi'"), `${template.id} label face`).toBe(Boolean(template.ui) && !plain);
      expect(siteTemplateMarkup(template.id, "en").introStyle.startsWith(`<style>#preloader{--font:${plain ? "'Open Sans'" : "'Poppins'"}`), `${template.id} intro font`).toBe(true);
    }
  });

  /** The face an Arabic template page gives a selector: the last rule that names it wins (the role rules share one specificity). */
  const family = (id: string, selector: string) => {
    const rules = [...siteTemplateMarkup(id, "ar").style.matchAll(/html\[dir=rtl\] :is\(([^)]*)\)\{font-family:([^}]*)\}/g)];
    return rules.filter((rule) => rule[1]!.split(",").includes(selector)).at(-1)?.[2]!.split(",")[0];
  };

  const plainArabic = ["candy", "chefgreen", "sweetshop"];

  it("keeps the heading face on the Arabic names, prices, buttons, table label and totals of a template that has one", () => {
    for (const id of ["grape", "bunday", "honey"]) {
      for (const selector of [".offer-cta", ".add-cart", ".deal-badge", ".cf-merchant", ".site-hero-name", ".product-name", ".sheet-name", ".cart-price", ".flip-price", ".cart-sum-total", ".sheet-total-value", ".cf-name", ".cf-big", ".cf-total strong"]) {
        expect(family(id, selector), `${id} ${selector}`).toBe("'NexTapHeadAr'");
      }
    }
  });

  it("draws every word of the plain Arabic templates, headings too, in the body face and loads no Arabic heading file", () => {
    for (const id of plainArabic) {
      const html = renderSitePage(northsideDemoProfileAr, { siteTemplateId: id });
      expect(html, id).not.toContain("NexTapHeadAr");
      expect(html, id).not.toContain(`${id}-arabic`);
      // no heading, name or button rule of the template overrides the Arabic page's own body face (site-rtl.css)
      for (const selector of [".section-title", ".cart-heading", ".hero-title", ".pay-title", ".sheet-name", ".product-name", ".add-cart", ".site-hero-name", ".cf-total strong"]) expect(family(id, selector), `${id} ${selector}`).toBeUndefined();
      expect(html).toContain("site-rtl.css");
    }
    const rtl = readFileSync("workers/phase1-foundation/public/profile-assets/site/site-rtl.css", "utf8");
    expect(rtl).toContain('html[dir="rtl"] *:not(svg):not(svg *) {\n  font-family: var(--font-arabic) !important;');
  });

  it("gives the two-line menu headings more room on those Arabic pages only", () => {
    const gap = "html[dir=rtl] .section-name{display:inline-block;margin-top:4px}";
    for (const template of siteTemplates) {
      expect(siteTemplateMarkup(template.id, "ar").style.includes(gap), `${template.id} ar`).toBe(plainArabic.includes(template.id));
      expect(siteTemplateMarkup(template.id, "en").style, `${template.id} en`).not.toContain(".section-name");
    }
  });

  it("still ships the Arabic heading files that pages published earlier name", () => {
    const publicRoot = "workers/phase1-foundation/public";
    const headers = readFileSync(`${publicRoot}/_headers`, "utf8");
    for (const file of ["candy-arabic.ee432c406a604bb7.woff2", "chefgreen-arabic.fa18340cda46b9ed.woff2", "sweetshop-arabic.fd885f4161c34603.woff2"]) {
      expect(existsSync(`${publicRoot}/profile-assets/fonts/templates/${file}`), `${file} on disk`).toBe(true);
      expect(headers, `${file} in _headers`).toContain(`/profile-assets/fonts/templates/${file}\n  Cache-Control: public, max-age=31536000, immutable`);
    }
  });

  it("carries no reference note in the catalog or in any rendered page", () => {
    const hasKey = (value: unknown, key: string): boolean => Array.isArray(value) ? value.some((item) => hasKey(item, key))
      : value !== null && typeof value === "object" && (key in value || Object.values(value).some((item) => hasKey(item, key)));
    for (const key of ["ref", "inspired", "inspiredBy", "mood", "nameAr"]) expect(hasKey(siteTemplates, key), `catalog key ${key}`).toBe(false);
    const catalog = JSON.stringify(siteTemplates);
    expect(catalog).not.toMatch(/inspired|"ref"/i);
    for (const template of siteTemplates) {
      const html = page(template, "en") + page(template, "ar");
      expect(html, template.id).not.toMatch(/inspired|"ref"/i);
    }
  });
});
