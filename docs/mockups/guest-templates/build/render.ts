// Renders the real guest page (demo fixture, English and Arabic) with the repo's own renderer, and one sample page per
// business type (business-types.ts) in both languages. Bundled and run by run.sh; writes raw HTML and bt.json into
// GT_WORK. Not part of any app build.
import { readFileSync, writeFileSync } from "node:fs";
import { sitePalette } from "../../../../workers/phase1-foundation/src/profile-ui/site/site-palette";
import { renderSitePage } from "../../../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfile } from "../../../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../../../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";
import { listBusinessTypePresets, presetOrderModes } from "../../../../workers/phase1-foundation/src/domain/profile-presentation";
import { BUSINESS_TYPE_WORDING, isBookingType } from "../../../../workers/phase1-foundation/src/domain/business-type-wording";
import { defaultFooterWord } from "../../../../workers/phase1-foundation/src/domain/profile-labels";
import { SAMPLES, sampleCatalog, sampleImages, sampleModel } from "./business-types";

const work = process.env.GT_WORK ?? "/tmp/nextap-guest-templates-work";
// publicPageSlug turns on the dine-in group order button, as on a published page.
writeFileSync(`${work}/raw-en.html`, renderSitePage(northsideDemoProfile, { publicPageSlug: "northside-coffee" }));
writeFileSync(`${work}/raw-ar.html`, renderSitePage(northsideDemoProfileAr, { publicPageSlug: "northside-coffee" }));

const presets = listBusinessTypePresets();
const types = SAMPLES.map((sample) => {
  const catalog = sampleCatalog(sample);
  for (const lang of ["en", "ar"] as const) {
    const model = sampleModel(sample, lang === "ar" ? northsideDemoProfileAr : northsideDemoProfile, lang);
    writeFileSync(`${work}/raw-${sample.id}-${lang}.html`, renderSitePage(model, { catalog, publicPageSlug: `${sample.id}-sample` }));
  }
  const preset = presets.find((p) => p.id === sample.id)!;
  const wording = BUSINESS_TYPE_WORDING[sample.id];
  return { id: sample.id, label: sample.label, business: sample.business, tier: preset.suggestedPlanTier,
    catalog: preset.sections.catalog, cart: preset.sections.cart, modes: presetOrderModes(preset),
    labels: Object.values(wording.labels ?? {}), search: wording.search ?? null,
    booking: isBookingType(sample.id), footerWord: defaultFooterWord(sample.business.en, "en"), sizeCharts: (sample.items ?? []).filter((i) => i.chart).length };
});
writeFileSync(`${work}/bt.json`, JSON.stringify({ types, images: sampleImages() }));

// The page derives its photo tints, glass and dark ink from the template's main and accent (site-palette.ts); the mockup
// takes the same derived tokens so no burgundy tint is left over on other palettes.
const templates = JSON.parse(readFileSync(new URL("../data/templates-v2.json", import.meta.url), "utf8")) as Array<{ id: string; main: string; accent: string }>;
const derived: Record<string, Record<string, string>> = {};
for (const t of templates) {
  const vars = sitePalette({ primary: t.main, secondary: t.accent }).vars;
  derived[t.id] = Object.fromEntries(vars.split(";").filter(Boolean).map((kv) => kv.split(":") as [string, string]).filter(([k]) => k !== "--primary" && k !== "--accent"));
}
writeFileSync(`${work}/derived.json`, JSON.stringify(derived));
