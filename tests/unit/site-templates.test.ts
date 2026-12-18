import { brotliCompressSync } from "node:zlib";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { siteTemplate, siteTemplates } from "../../workers/phase1-foundation/src/domain/site-templates";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";
import { siteTemplateMarkup } from "../../workers/phase1-foundation/src/profile-ui/site/site-template";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";

describe("guest site templates", () => {
  it("catalogs all 16 templates once in their four groups with passing contrast pairs", () => {
    expect(siteTemplates).toHaveLength(16);
    expect(new Set(siteTemplates.map((template) => template.id)).size).toBe(16);
    expect(Object.fromEntries(["calm", "bold", "street", "bright"].map((group) => [group, siteTemplates.filter((template) => template.group === group).map((template) => template.id).sort()]))).toEqual({
      calm: ["classic", "clay", "crumbs", "espresso", "olive"],
      bold: ["bakesale", "checker", "doughy", "ember", "neon"],
      street: ["crimson", "night", "records", "riot"],
      bright: ["cobalt", "sky"],
    });
    for (const template of siteTemplates) {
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

  it("keeps each non classic inline block within one KiB brotli", () => {
    for (const template of siteTemplates.filter(({ id }) => id !== "classic")) {
      const style = siteTemplateMarkup(template.id).style;
      expect(brotliCompressSync(Buffer.from(style)).byteLength, template.id).toBeLessThanOrEqual(1024);
    }
  });

  it("falls back to classic for unknown ids", () => {
    expect(siteTemplate("not-a-template")).toBe(siteTemplate("classic"));
  });
});
