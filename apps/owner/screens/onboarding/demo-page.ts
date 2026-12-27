// Owns the full-page demo's content: the guest page's complete demo business (profile-ui/demo-fixtures.ts, site-demo-ar.ts) in one
// style, with the owner's own name, logo, cover and area put in and the demo's name replaced everywhere, its contacts and links inert.
// Loaded only when the full page opens (template-preview.tsx imports it on demand), so the demo data is never in the app's first code.
// Excludes the guard that stops the page doing anything real (demo-guard.ts) and the own-page previews (browser-preview.ts).
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { PreviewContext } from "@/workers/phase1-foundation/src/domain/preview-page";
import { presentationOf } from "@/workers/phase1-foundation/src/domain/profile-presentation";
import { applyBusinessBrandSettings } from "@/workers/phase1-foundation/src/domain/publication-media";
import { applyMediaInfo } from "@/workers/phase1-foundation/src/domain/publication-media/media-info";
import { northsideDemoProfile } from "@/workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { withProfileDraftDefaults } from "@/workers/phase1-foundation/src/profile-ui/profile-draft-defaults";
import type { BusinessProfileViewModel } from "@/workers/phase1-foundation/src/profile-ui/profile-view-model";
import { renderSitePage, siteDataForProfile } from "@/workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfileAr } from "@/workers/phase1-foundation/src/profile-ui/site/site-demo-ar";
import { withDemoGuard } from "./demo-guard";

export type DemoInput = {
  model: ProfileModel; context: PreviewContext; template: string; language: "ar" | "en";
  /** The owner's business name and area in that language; an empty name reads "Your business" (`fallbackName`), an empty area keeps the demo's. */
  name: string; area: string; fallbackName: string;
};

const NOWHERE = "#";

/** A copy of `value` with `change` applied to every text in it. */
function mapText<T>(value: T, change: (text: string) => string): T {
  if (typeof value === "string") return change(value) as T;
  if (Array.isArray(value)) return value.map((item) => mapText(item, change)) as T;
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapText(item, change)])) as T;
}

/** The demo's name, in both languages, becomes the owner's; its handles and network name a plain word. */
const renamer = (name: string) => (text: string): string => (text.startsWith("/profile-assets/") ? text
  : text.replace(/مقهى نورثسايد|نورثسايد|Northside Coffee|Northside/g, () => name).replace(/northside(coffee)?/g, "yourpage"));

export function demoModel({ model, context, language, name, area, fallbackName }: DemoInput): BusinessProfileViewModel {
  const demo = language === "ar" ? northsideDemoProfileAr : northsideDemoProfile;
  // the owner's logo and cover exactly as their own page would show them (none yet: none here, never the demo's photo logo)
  const own = applyMediaInfo(applyBusinessBrandSettings(withProfileDraftDefaults(model as unknown as Partial<BusinessProfileViewModel>, context.language),
    context.brand as Parameters<typeof applyBusinessBrandSettings>[1]), context.media);
  const shownName = name.trim() || fallbackName;
  const renamed = mapText(demo, renamer(shownName));
  return {
    ...renamed,
    brandName: shownName,
    businessName: shownName,
    location: area.trim() || renamed.location,
    logo: own.logo,
    cover: own.cover,
    mediaBasePath: `${context.basePath}/preview/media`,
    contact: { phone: renamed.contact.phone, whatsapp: "https://wa.me/0", vcard: NOWHERE },
    actions: { ...renamed.actions, directions: NOWHERE, reviews: NOWHERE, catalogHref: NOWHERE },
    socialLinks: renamed.socialLinks.map((link) => ({ ...link, href: NOWHERE })),
    ...(renamed.branches ? { branches: renamed.branches.map((branch) => ({ ...branch, directionsHref: NOWHERE, ...(branch.linkHref ? { linkHref: NOWHERE } : {}) })) } : {}),
    ...(renamed.wifi ? { wifi: { ...renamed.wifi, slug: "demo" } } : {}),
  };
}

/** The demo page's HTML in one style. It carries no analytics page, so no tap is ever counted. */
export function demoPageHtml(input: DemoInput): string {
  const model = demoModel(input);
  // the classic style in the owner's own palette, as their page has it (every other style brings its own colours)
  const palette = input.context.classicPalette;
  if (input.template === "classic" && palette) model.presentation = presentationOf({ businessTypePresetId: null }, {}, palette);
  const data = mapText(siteDataForProfile(model), renamer(model.businessName));
  return withDemoGuard(renderSitePage(model, { siteTemplateId: input.template, siteData: data }));
}
