import { brotliCompressSync } from "node:zlib";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { siteTemplate, siteTemplates } from "../../workers/phase1-foundation/src/domain/site-templates";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";
import { siteTemplateMarkup } from "../../workers/phase1-foundation/src/profile-ui/site/site-template";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";

describe("guest site templates", () => {
  it("catalogs all 38 templates once in their four groups with passing contrast pairs", () => {
    expect(siteTemplates).toHaveLength(38);
    expect(new Set(siteTemplates.map((template) => template.id)).size).toBe(38);
    expect(Object.fromEntries(["calm", "bold", "street", "bright"].map((group) => [group, siteTemplates.filter((template) => template.group === group).map((template) => template.id).sort()]))).toEqual({
      calm: ["candycart", "chefgreen", "classic", "clay", "crumbs", "espresso", "menublue", "olive", "plum", "satori", "velvet"],
      bold: ["bakesale", "checker", "chocorange", "doughy", "ember", "freshprep", "garden", "honey", "neon", "paprika", "sprout"],
      street: ["bunday", "crimson", "night", "records", "riot", "streetyellow", "tangerine"],
      bright: ["candy", "cherrypink", "cobalt", "cookieblue", "fiesta", "grape", "sky", "softserve", "sweetshop"],
    });
    for (const template of siteTemplates) {
      expect(template.nameEn.length, template.id).toBeGreaterThan(0);
      expect("nameAr" in template, `${template.id}: names are English only`).toBe(false);
      for (const [pair, value] of Object.entries(template.contrast)) {
        if (template.id === "classic" && pair === "Small grey text on page") expect(value).toBe(4.27);
        else expect(value, `${template.id}: ${pair}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps the English and Arabic classic demo documents byte identical", () => {
    for (const profile of [northsideDemoProfile, northsideDemoProfileAr]) {
      const before = renderSitePage(profile);
      const explicitClassic = renderSitePage(profile, { siteTemplateId: "classic" });
      expect(createHash("sha256").update(explicitClassic).digest("hex")).toBe(createHash("sha256").update(before).digest("hex"));
    }
  });

  // The shared type scale and role rules (site-template-css.ts) are about 1.3 KiB brotli of this; a template's own faces and intro fit add the rest.
  it("keeps each non classic inline block (faces, intro fit and page style) within two KiB brotli", () => {
    for (const template of siteTemplates.filter(({ id }) => id !== "classic")) {
      for (const language of ["en", "ar"] as const) {
        const markup = siteTemplateMarkup(template.id, language);
        const inline = markup.fontStyle + markup.introStyle + markup.style;
        expect(brotliCompressSync(Buffer.from(inline)).byteLength, `${template.id} ${language}`).toBeLessThanOrEqual(2048);
      }
    }
  });

  it("falls back to classic for unknown ids", () => {
    expect(siteTemplate("not-a-template")).toBe(siteTemplate("classic"));
  });
});
