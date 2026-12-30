// Owns the owner preview of a draft page as one pure step: the draft's content plus what the Worker knows that the draft does not
// (`PreviewContext`: the page's settings, brand, palette, Wi-Fi fields, loyalty, catalog and photo facts) into the page's HTML. The
// Worker's preview route and the owner app's in-browser preview (apps/owner/screens/onboarding/browser-preview.ts) both call it, so the
// two can never draw a different page. It reads nothing and keeps no state. Excludes loading the context (domain/preview-context.ts).
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import { withProfileDraftDefaults } from "../profile-ui/profile-draft-defaults";
import { getProfileTemplate } from "../profile-templates";
import type { PublishedCatalog } from "./catalog";
import { getEntitlements, planHasProFeature, tierHasFeature } from "./entitlements";
import type { PageLoyalty } from "./loyalty-page-line";
import { presentationOf } from "./profile-presentation";
import { analyticsActionsFor } from "./profile-tracking";
import { withoutBlankServices } from "./profile-language-bound";
import { guestLanguageOf, languageSwitchOn, otherLanguage, rebasedProfile, translatedProfile, withoutTranslations, type PageLanguage } from "./profile-translations";
import { applyBusinessBrandSettings } from "./publication-media";
import { applyMediaInfo, type PreviewMediaInfo } from "./publication-media/media-info";
import { siteTemplates } from "./site-templates";

/** What the preview needs beside the draft's content. `media` holds the facts of the photos the draft may show. */
export type PreviewContext = {
  pageId: string;
  templateId: string;
  language: string;
  /** The page's own clock. */
  timeZone?: string | null;
  planTier: string | null;
  planPro: boolean;
  presetId: string | null;
  brand: { paletteId: string; logoAssetId: string | null; coverAssetId: string | null; siteTemplateId: string | null };
  /** The classic style's palette colours; null when the brand uses another style (its own colours apply). */
  classicPalette: { primary: string; secondary: string } | null;
  /** The Wi-Fi form's fields when the form is on and assigned; [] otherwise. */
  wifiFields: NonNullable<BusinessProfileViewModel["wifi"]>["fields"];
  loyalty: PageLoyalty | null;
  catalogEnabled: boolean;
  /** The draft catalog as the preview shows it (item-window files, sold out, the live offers applied); null without a catalog. */
  catalog: PublishedCatalog | null;
  liveOffers?: BusinessProfileViewModel["liveOffers"];
  catalogMedia?: Record<string, string>;
  media: Record<string, PreviewMediaInfo>;
  /** The owner path of this page (`/owner/businesses/<b>/pages/<p>`): photos come from `<basePath>/preview/media`. */
  basePath: string;
};

export type PreviewOptions = {
  /** The page as guests see it (no editor marks or examples), in the guests' first language. */
  customer: boolean;
  /** The editor's preview draws the page as guests see it: the marks stay, the examples and "+ Add" cards do not. */
  asGuests?: boolean;
  /** Show the guests' other language (customer view, language switch on). */
  lang?: string | null;
  /** Open the customer view in this language instead of the guests' first one (the setup wizard shows the page in the owner's language).
   *  Nothing is saved or published; text with no translation keeps the owner's own. */
  viewer?: string | null;
  /** Draw the draft in another page style (the setup wizard's style cards); nothing is saved. */
  template?: string | null;
  /** The language switch's link, for the language it leads to; the Worker's own preview default is its query string. */
  languageSwitchHref?: (target: PageLanguage, showingSecond: boolean) => string;
};

const defaultSwitchHref = (target: PageLanguage, showingSecond: boolean) => (showingSecond ? "?view=customer#lang" : `?view=customer&lang=${target}#lang`);

/** The draft page's HTML, exactly as the Worker's owner preview draws it. Throws when the stored content cannot be drawn. */
export function previewPageHtml(content: Partial<BusinessProfileViewModel> & { orderModes?: unknown }, context: PreviewContext, options: PreviewOptions): string | null {
  const template = getProfileTemplate(context.templateId);
  if (!template) return null;
  const model = applyMediaInfo(applyBusinessBrandSettings(withProfileDraftDefaults(content, context.language), context.brand as Parameters<typeof applyBusinessBrandSettings>[1]), context.media);
  const presentation = presentationOf({ businessTypePresetId: context.presetId, orderModes: content.orderModes }, context.brand, context.classicPalette);
  if (model.wifi) model.wifi = { ...model.wifi, fields: context.wifiFields, formEnabled: context.wifiFields.length > 0 };
  model.presentation = presentation;
  model.catalogEnabled = context.catalogEnabled;
  model.mediaBasePath = `${context.basePath}/preview/media`;
  model.analyticsPageId = context.pageId;
  model.editorCatalogReference = `${context.basePath}/preview/catalog.json`;
  model.analyticsActions = analyticsActionsFor(context.planTier, context.planPro, model);
  model.analyticsEnabled = planHasProFeature(context.planTier, context.planPro, "analyticsPack");
  model.waiterScan = tierHasFeature(context.planTier, "waiterScan");
  model.loyalty = context.loyalty;
  // menu times run on the café's clock: the owner's pick of a zone, else the page's, as publishing decides it
  if (context.catalog?.menuTimes) model.pageTimeZone = model.cafeTimeZone || context.timeZone || "Africa/Cairo";
  if (context.catalog) {
    if (context.liveOffers) model.liveOffers = context.liveOffers;
    if (context.catalogMedia) model.catalogMedia = context.catalogMedia;
  }
  // Customer view shows the page in the language guests see first (the owner's choice); with the switch on it shows the switch, and the
  // other language on request, exactly as publishing does (domain/publication-pages.ts guestFirstProfile).
  const first = options.viewer === "en" || options.viewer === "ar" ? options.viewer : guestLanguageOf(model);
  // The editing view stays in the page's own language unless a viewer is named (the new setup's "Move or hide parts").
  const guest = options.customer || options.viewer === first ? rebasedProfile(model, first) : model;
  const second = options.customer && languageSwitchOn(guest) ? otherLanguage(guest.language) : null;
  const showSecond = second !== null && options.lang === second;
  const shown = showSecond ? translatedProfile(guest, second) : options.customer ? withoutBlankServices(withoutTranslations(guest)) : withoutTranslations(guest);
  if (second) shown.languageSwitchHref = (options.languageSwitchHref ?? defaultSwitchHref)(second, showSecond);
  const styled = siteTemplates.find((entry) => entry.id === options.template)?.id;
  const html = template.renderProfile(shown, { editor: !options.customer, asGuests: options.asGuests ?? false, catalog: context.catalog, siteTemplateId: styled ?? presentation.siteTemplate ?? null });
  // "See my page" at an hour. Only this preview of a draft with menu times takes a moment from outside; no published page loads the script.
  return options.customer && context.catalog?.menuTimes ? html.replace("</body>\n</html>", '<script src="/profile-assets/editor/menu-times-preview.js" defer></script>\n</body>\n</html>') : html;
}

/** Whether the plan includes the catalog (the preview hides it otherwise). */
export const previewCatalogEnabled = (planTier: string | null): boolean => getEntitlements(planTier).catalog;
