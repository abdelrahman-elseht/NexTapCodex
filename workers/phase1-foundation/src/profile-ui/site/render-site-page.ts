// Renders the owner prototype public page as one HTML document: head, body, and script order.
// Owns the shell only. The bound page (renderSitePage) takes BusinessProfileViewModel; the raw page (renderSitePageRaw) is the slice-1 verbatim copy kept for pixel comparison.
// Body markup lives in site-body-profile.ts (bound) and site-body-profile-raw.ts (raw); CSS and scripts are static files under public/profile-assets/site.
// An Arabic page (model language "ar") is the same document with dir="rtl", site-rtl.css, Tajawal, and the Arabic copy.

import { siteBodyOverlaysMarkup } from "./site-body-overlays";
import { wallets, walletWindows } from "./site-wallet-window";
import { siteBodyProfileRawMarkup } from "./site-body-profile-raw";
import { sitePreloaderMarkup } from "./site-body-preloader";
import { sitePageColor } from "./site-page-color";
import { sitePalette, type SitePalette } from "./site-palette";
import { sitePriceStyle, siteTemplateMarkup } from "./site-template";
import { appFitScript, renderSiteProfileBody } from "./site-body-profile";
import { siteImageSources } from "./site-profile-helpers";
import { tapBeaconScript } from "./site-tap-beacon";
import type { BusinessProfileViewModel } from "../profile-view-model";
import { escapeHtml } from "../profile-view-model";
import { renderSiteDataScript, siteCatalogData, type SiteData } from "./site-data";
import { siteDataFixture } from "./site-data-fixture";
import { siteDataFixtureAr } from "./site-demo-ar";
import { sitePageData } from "./site-page-data";
import { siteCartSettings } from "./site-cart-settings";
import type { PublishedCatalog } from "../../domain/catalog";
import { withEditorSamples } from "./site-editor-samples";
import { guestAttrs, publicMarks, type EditorMarks } from "./site-editor-marks";
import { SITE_COPY_AR, localizeStaticMarkup, siteCopy, type SiteCopyLanguage } from "./site-copy";
import { siteMessages } from "./site-messages";
import { siteShareMetaTags } from "./site-share-meta";
import { siteDataVersion } from "./site-version";
import { siteFirstScreenPreloads, siteRevealPreloads } from "./site-reveal-preloads";
import { DEFAULT_PAGE_CURRENCY, PAGE_CURRENCIES, isPageCurrency } from "../../domain/profile-visitor-settings";
import { labelCopy, type LabelGroup } from "../../domain/profile-labels";
import { takesTableOrders } from "../../domain/profile-presentation";
import { BUILT_IN_SEARCH_PLACEHOLDER, businessTypeSearch, withBusinessTypeWording } from "../../domain/business-type-wording";

/** The renamed words the page's scripts and its static overlay screens use; titles and home buttons are in the server markup. */
const SCRIPT_LABEL_GROUPS: readonly LabelGroup[] = ["menu", "cart"];

const siteAssetBase = "/profile-assets/site";

// The published catalog keeps English and Arabic labels together. The demo fixtures are split by page language, so
// the English demo needs the English display values plus the Arabic labels used to match a cart saved on the other page.
const siteDataFixtureEn: SiteData = {
  ...siteDataFixture,
  catalog: {
    ...siteDataFixture.catalog,
    categories: siteDataFixtureAr.catalog.categories,
    products: siteDataFixture.catalog.products.map((product) => {
      const arabic = siteDataFixtureAr.catalog.products.find((candidate) => candidate.id === product.id);
      if (!arabic) return product;
      return {
        ...product,
        title: { ...product.title, ...(arabic.title.ar ? { ar: arabic.title.ar } : {}) },
        options: product.options.map((group, index) => ({
          ...group,
          ...(arabic.options[index] ? {
            title: { ...group.title, ...(arabic.options[index]!.title.ar ? { ar: arabic.options[index]!.title.ar } : {}) },
            values: group.values.map((value, valueIndex) => {
              const arabicValue = arabic.options[index]!.values[valueIndex];
              if (!arabicValue || typeof arabicValue === "string") return value;
              const arabicLabel = "label" in arabicValue ? arabicValue.label : arabicValue;
              if (typeof arabicLabel !== "object" || !arabicLabel.ar) return value;
              if (typeof value === "string") return { label: { en: value, ar: arabicLabel.ar } };
              if (!("label" in value) || typeof value.label !== "object") return value;
              return { ...value, label: { ...value.label, ar: arabicLabel.ar } };
            }),
          } : {}),
        })),
      };
    }),
  },
};

// Before site.css arrives the intro's cover is drawn inline, so the page cannot show under it. The intro's own CSS is inline too
// (site-preloader-style.ts), so its letters play from the first paint; only the panels' opening waits for site.css (the gate).
// The page colour (site-page-color.ts) is on the html tag itself, in the first bytes, and again in this style, so a reload in
// any browser shows that colour, never white, from its first paint until the page is styled (site.css sets the same).
const firstPaintGate = '<style>html { background: var(--primary, ' + sitePageColor + '); } :where(body > :not(#preloader)) { visibility: var(--app-css, hidden); }'
  + '#preloader { position: fixed; inset: 0; z-index: 1000; background-color: var(--primary, ' + sitePageColor + '); }'
  + 'html[data-loading] body > :not(#preloader) { opacity: 0 !important; }'
  + '#preloader[hidden] { display: none; }</style>';

// Same order and placement as the prototype: head scripts run before the body is parsed, body scripts run at the end of the body.
// Classic scripts without defer keep the prototype's synchronous execution order.
const headScripts = ["flow-number"];
// catalog-data.js maps the embedded site data (site-data.ts) for catalog.js, so it runs first.
// The bound page runs the preloader gate from its markup (site-body-preloader.ts) and defers the head and body scripts (order kept); sw-register follows them.
// profile-cart-routing.js (shared with the old public cart: charge arithmetic and the WhatsApp URL) and cart-order.js run before cart.js.
// open-status.js writes the hero's open or closed line from the café's hours (opening-schedule.ts) on every page.
const bodyScripts = ["catalog-data", "select-pill", "catalog", "carousel", "shell", "/profile-assets/profile-cart-routing.js", "cart-order", "pager-request", "cart", "scroll-thumb", "morph-dialog", "windows", "faq", "services", "decode", "open-status"];
// Customer first view: catalog/cart/payment code is fetched by lazy-loader.js after first paint.
// The local demo (npm run dev:staff, SITE_SCRIPT_BUNDLE) serves the head script and these as one minified file, first-view.js,
// built in this order by scripts/build-demo-public.mjs, which reads both lists from this file.
const FIRST_VIEW_BUNDLE = "first-view";
const customerFirstViewScripts = ["carousel", "shell", "scroll-thumb", "faq", "services", "decode", "open-status", "lazy-loader", "sw-register"];
// The owner preview adds editor-cart-sample.js before cart.js (a sample cart line) and editor-marks.js after the prototype's scripts (catalog markers), and the bridge from the editor folder.
// catalog.js and cart.js both use the shared SelectPill (select-pill.js), so it loads before catalog.js here as in lazy-loader.js.
const editorScripts = ["catalog-data", "select-pill", "catalog", "editor-cart-sample", ...bodyScripts.slice(3), "editor-marks", "sw-register"];

// Self-hosted prototype Poppins and Open Sans faces are in site/fonts. Two first-view faces are preloaded, as their small
// "basic" files (the characters the English copy uses): body text (Open Sans 400) and headings (Poppins 600). Open Sans 600
// and Poppins 500 load from fonts.css when the page uses them, so the first view asks for two fonts, not three.
const selfHostedFontsCss = `${siteAssetBase}/fonts/fonts.css`;
const preloadedFonts = ["open-sans-basic-400", "poppins-basic-600", "open-sans-basic-600"].map((name) => `${siteAssetBase}/fonts/${name}.woff2`);
// The prototype uses Open Sans 400/600 and Poppins 500/600; both bound and raw pages use the local font sheet.
const selfHostedFontPreloads = preloadedFonts.map((href) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin>`);
const selfHostedFontLinks = [...selfHostedFontPreloads, `<link rel="stylesheet" href="${selfHostedFontsCss}">`];
const selfHostedFontSheet = `<link rel="stylesheet" href="${selfHostedFontsCss}">`;
// Arabic pages use Tajawal (the repo's profile font, with Arabic and Latin ranges) for all text, so only its two faces load.
const arabicFontLinks = ["/profile-assets/fonts/tajawal-400-500.65d457016b34bfa0.woff2", "/profile-assets/fonts/tajawal-600-700.dc3ac11aa47eef22.woff2"]
  .map((href) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin>`);
const arabicStylesheet = `${siteAssetBase}/site-rtl.css`;

// a name starting with "/" is a shared public script (path as given); any other name is a file of the site folder
const scriptHref = (name: string) => (name.startsWith("/") ? name : `${siteAssetBase}/${name}.js`);
const scriptTag = (name: string) => `<script src="${scriptHref(name)}"></script>`;
// Deferred scripts keep their document order and run after parsing, before DOMContentLoaded.
// fetchpriority="high": Chrome gives deferred scripts Low priority, so on a 3G line (2 s a request, 400 kbps) the first-view
// code (lazy loader, carousels) queued behind the photos and arrived at 11 s, after the intro, leaving Top picks empty.
// They are small, and still run in order after parsing.
const deferScriptTag = (name: string) => scriptTag(name).replace("></script>", ' defer fetchpriority="high"></script>');

interface ShellOptions {
  title: string;
  /** Link preview tags after the title (site-share-meta.ts); the public page only. */
  shareMeta?: string[];
  bodyClass: string;
  body: string;
  siteData: SiteData;
  fontLinks: string[];
  /** Head links that start the catalog files and the first Top picks photo early (site-reveal-preloads.ts); public pages with a catalog only. */
  revealPreloads?: string[];
  /** Preloads of the first-screen photos (site-reveal-preloads.ts), placed after the fonts (the text must be right when the panels open) and before the page scripts. */
  firstScreenPreload?: string[];
  scripts: string[];
  language?: SiteCopyLanguage;
  editor?: boolean;
  /** Extra attributes on the html element (editor only: the catalog sample flag). */
  htmlAttrs?: string;
  /** Bound page: page scripts run after parsing in the same order, so the preloader gate runs first. */
  deferScripts?: boolean;
  /** Bound page: the font sheet is linked in the body after the preloader gate, so the gate does not wait for it. */
  fontSheetInBody?: boolean;
  /** Head scripts; the bundled demo page passes none (flow-number is the first part of its bundle). */
  head?: string[];
  /** The café's colours (site-palette.ts); the template's own when absent. */
  palette?: SitePalette;
  templateVars?: string; templateStyle?: string;
  templateFonts?: string; // a template's font faces, in the head after the page's stylesheets (site-template.ts)
}

function documentShell({ title, shareMeta = [], bodyClass, body, siteData, fontLinks, revealPreloads = [], firstScreenPreload = [], scripts, language = "en", editor = false, htmlAttrs = "", deferScripts = false, fontSheetInBody = false, head = headScripts, palette = sitePalette(null), templateVars = "", templateStyle = "", templateFonts = "" }: ShellOptions): string {
  const rtl = language === "ar";
  // The page scripts sit at the end of the body, after the embedded site data (about 100 KB in), so the browser met them only
  // when the whole page had arrived; a preload in the head starts them with the first bytes (they still run in order, after parsing).
  const firstViewPreloads = deferScripts ? scripts.map((name) => `<link rel="preload" href="${scriptHref(name)}" as="script" fetchpriority="high">`) : [];
  return [
    "<!DOCTYPE html>",
    `<html lang="${language}"${rtl ? ' dir="rtl"' : ""}${editor ? ' data-nextap-editor="true"' : ""}${htmlAttrs} style="background-color:${palette.pageColor}${palette.vars ? ";" + palette.vars : ""}${templateVars ? ";" + templateVars : ""}">`,
    "<head>",
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1">',
    // Browser bars in the page colour (--primary in site.css): Chrome on Android and Safari before iOS 26 read this.
    `<meta name="theme-color" content="${palette.pageColor}">`,
    `<title>${title}</title>`,
    ...shareMeta,
    firstPaintGate,
    ...(palette.css ? [palette.css] : []),
    // The two stylesheets sit in the body (about 16 KB in) and block the first paint, so they are asked for before the fonts and photos: on a
    // 3G line six requests run at a time, and the stylesheet found later waited a round trip (2 s) behind the preloads.
    ...(fontSheetInBody ? [`<link rel="preload" href="${selfHostedFontsCss}" as="style">`] : []),
    `<link rel="preload" href="${siteAssetBase}/site.css" as="style">`,
    ...fontLinks,
    ...firstScreenPreload,
    ...firstViewPreloads,
    ...revealPreloads,
    ...(rtl ? [`<link rel="stylesheet" href="${arabicStylesheet}">`] : []),
    ...(templateFonts ? [templateFonts] : []), // after the stylesheets: a later face of a family wins
    ...(editor ? [`<link rel="stylesheet" href="${siteAssetBase}/site-overlay.css">`, '<link rel="stylesheet" href="/profile-assets/editor/editor-bridge.css">'] : []),
    ...(editor ? ['<script src="/profile-assets/editor/editor-bridge.js" defer></script>'] : []),
    ...head.map(deferScripts ? deferScriptTag : scriptTag),
    "</head>",
    `<body${bodyClass}>`,
    body.replace('<!-- site stylesheet -->', `${fontSheetInBody ? selfHostedFontSheet : ""}<link rel="stylesheet" href="${siteAssetBase}/site.css">${templateStyle}`),
    renderSiteDataScript(siteData),
    ...scripts.map(deferScripts ? deferScriptTag : scriptTag),
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/** The bound page: profile sections and page values come from the view model. */
export function siteDataForProfile(model: BusinessProfileViewModel, catalog?: PublishedCatalog | null, publicPageSlug: string | null = null): SiteData {
  const language: SiteCopyLanguage = model.language === "ar" ? "ar" : "en";
  // The demo catalog carries both languages on both pages, as a published catalog does, so a cart saved on one page
  // still counts on the other (the cart matches a saved option by the other language's label).
  const base = language === "ar" ? siteDataFixtureAr : siteDataFixtureEn;
  // The page's scripts look up the menu and cart words here; the owner's renamed ones win (domain/profile-labels.ts).
  const ownCopy = labelCopy(model.labels, SCRIPT_LABEL_GROUPS);
  const copy = Object.keys(ownCopy).length ? { ...(language === "ar" ? SITE_COPY_AR : {}), ...ownCopy } : language === "ar" ? SITE_COPY_AR : {};
  const page = sitePageData(model);
  // offers on the whole menu or on categories take their item ids from the menu this page shows
  const settings = siteCartSettings(model, (catalog === undefined ? base.catalog : catalog)?.products);
  // The waiter page reads table orders only: a page without them (a shop, a salon, on-site switched off) has none, and
  // its pager is answered by the cashier alone; a "general" page keeps it as before types (takesTableOrders).
  const tableOrders = takesTableOrders(model.presentation?.preset.id, settings.orderModes.some((mode) => mode.id === "dine_in"));
  // The business's own currency (EGP when the owner has not chosen one), shown in the page language; never the demo's.
  const currencyCode = isPageCurrency(model.currency) ? model.currency : DEFAULT_PAGE_CURRENCY;
  const owner = { currency: PAGE_CURRENCIES[currencyCode][language], currencyCode, messages: siteMessages(language, model.visitorMessages), ...(model.loyalty ? { loyalty: model.loyalty } : {}), ...(model.waiterScan && tableOrders ? { waiter: 1 as const } : {}) };
  if (catalog === undefined) return { ...base, language, copy, settings, page, publicPageSlug, ...owner };
  return { ...base, ...siteCatalogData(catalog, model.liveOffers, model.mediaBasePath, language), ...(model.catalogMedia ? { media: model.catalogMedia } : {}), language, copy, settings, page, publicPageSlug, ...owner };
}

/** Editor markers on the static cart screens (their contents are rendered by cart.js). */
function editorOverlays(overlays: string): string {
  return overlays
    .replace('id="cart-receive"', 'id="cart-receive" data-edit-section="order-modes"')
    .replace('id="cart-summary"', 'id="cart-summary" data-edit-section="order-charges"');
}

/** pageUrl: the page's own absolute https address (its /b/<slug> URL), used for the link preview's og:url and absolute og:image. */
export function renderSitePage(input: BusinessProfileViewModel, options: { editor?: boolean; siteData?: SiteData; catalog?: PublishedCatalog | null; publicPageSlug?: string | null; scriptBundle?: boolean; pageUrl?: string | null; version?: boolean; siteTemplateId?: string | null; asGuests?: boolean } = {}): string {
  // The business type's wording (titles, buttons, Book now message) fills what the owner left unset (business-type-wording.ts).
  const presetId = input.presentation?.preset.id;
  const typed = withBusinessTypeWording(input, presetId);
  // The page's own address also fills the {link} placeholder of a Book now message (site-cta.ts).
  const model = options.pageUrl && !typed.pageUrl ? { ...typed, pageUrl: options.pageUrl } : typed;
  const editor = options.editor === true, asGuests = editor && options.asGuests === true;
  const bundle = options.scriptBundle === true && !editor;
  const language: SiteCopyLanguage = model.language === "ar" ? "ar" : "en";
  const copy = siteCopy(language);
  const catalogEnabled = model.catalogEnabled !== false && model.presentation?.preset.sections.catalog !== false;
  const cartEnabled = catalogEnabled && model.presentation?.preset.sections.cart !== false;
  // The owner preview shows examples for empty sections and an empty catalog, never the public page or a preview asGuests.
  const samples = editor ? withEditorSamples(model) : null;
  const pageModel = (asGuests ? null : samples?.model) ?? model;
  const marks: EditorMarks = samples ? { on: true, asGuests, samples: asGuests ? new Set() : samples.sections, hidden: new Set() } : publicMarks;
  const sampleCatalog = editor && catalogEnabled && !(options.catalog?.products.length);
  const catalogLabel = language === "ar" ? `${model.businessName} ${copy("Catalog")}` : `${model.businessName} catalog`;
  const search = businessTypeSearch(presetId, language);
  const overlayCopy = { ...(search ? { [BUILT_IN_SEARCH_PLACEHOLDER]: search } : {}), ...labelCopy(model.labels, SCRIPT_LABEL_GROUPS) };
  let overlays = localizeStaticMarkup(siteBodyOverlaysMarkup, language, overlayCopy).replace('aria-label="Northside Coffee catalog"', `aria-label="${escapeHtml(catalogLabel)}"`);
  if (editor) overlays = editorOverlays(overlays);
  // the menu page's header: the logo file Home already loaded, the name, and the open line (written by open-status.js)
  const logo = model.logo.src || model.logo.mediaAssetId ? `<img class="cat-logo"${siteImageSources(model.mediaBasePath, model.logo)} alt="">` : "";
  overlays = overlays.replace('<div class="cat-who" data-cat-who></div>', () => `<div class="cat-who">${logo}<div><p dir="auto" class="cat-name">${escapeHtml(model.brandName)}</p><p dir="auto" class="cat-open" data-open-line></p></div></div>`);
  overlays = walletWindows(overlays, wallets(pageModel));
  // The form says where the answers go. A sign-up is kept 7 days at most (routes' retentionDays, domain/owner-features.ts),
  // so the line stays true when the owner picks fewer days without publishing again.
  if (model.wifi?.formEnabled) {
    // "{name}" is filled with itself first, so the name can go in escaped and in its own text direction.
    const words = escapeHtml(copy("Your details go to {name}. NexTap deletes them within 7 days.", { name: "{name}" }))
      .replace("{name}", () => `<bdi>${escapeHtml(model.businessName)}</bdi>`);
    overlays = overlays.replace('<div class="wifi-fields" id="wifi-fields"></div>', (fields) => `${fields}\n          <p class="pay-note" id="wifi-privacy">${words}</p>`);
  }
  if (!catalogEnabled) overlays = overlays.replace('<div class="page" id="page-catalog">', '<div class="page" id="page-catalog" hidden>')
    .replace('<button class="tab" type="button" data-index="1"', '<button class="tab" type="button" hidden data-index="1"');
  if (!cartEnabled) overlays = overlays.replace('<div class="page" id="page-cart">', '<div class="page" id="page-cart" hidden>')
    .replace('<button class="tab" type="button" data-index="2"', '<button class="tab" type="button" hidden data-index="2"');
  // A one-page business (no catalog, so no cart either) has nothing to switch to, so the bottom navigation goes (owner, Dec 17).
  if (!catalogEnabled) overlays = overlays.replace('<nav class="tabbar"', '<nav hidden class="tabbar"');
  const template = siteTemplateMarkup(options.siteTemplateId, language);
  const palette = template.id !== "classic"
    ? sitePalette({ primary: template.colors.main, secondary: template.colors.accent })
    : sitePalette(model.presentation?.palette);
  const builtData = options.siteData ?? (sampleCatalog && !asGuests ? siteDataForProfile(pageModel, undefined, options.publicPageSlug ?? null) : siteDataForProfile(pageModel, options.catalog, options.publicPageSlug ?? null));
  // A café on its own palette (owner, Dec 15): the Wi-Fi QR is drawn in its colours, N mark included (data-qr, read by
  // gold-qr-swarm.js), so the page leaves out the stored SVG, which the owner app draws in NexTap's gold.
  let siteData = builtData;
  if (palette.wifiQr) {
    overlays = overlays.replace('id="wifi-qr"', `id="wifi-qr" data-qr="${palette.wifiQr}"`);
    const wifi = builtData.page?.wifi;
    if (builtData.page && wifi?.qrSvgPath !== undefined) {
      const drawn = { ...wifi };
      delete drawn.qrSvgPath;
      siteData = { ...builtData, page: { ...builtData.page, wifi: drawn } };
    }
  }
  const profileTitle = language === "ar" ? copy("Profile") : "Profile";
  return documentShell({
    title: `${escapeHtml(model.businessName)} – ${profileTitle}`,
    ...(editor ? {} : { shareMeta: siteShareMetaTags(model, options.pageUrl) }),
    bodyClass: "",
    body: renderSiteProfileBody(pageModel, { preloader: !editor, marks, introStyle: template.introStyle, stackedArabic: template.stackedArabic }) + overlays
      + tapBeaconScript(pageModel.analyticsPageId, pageModel.analyticsEnabled, editor),
    // A published page carries its menu version, the token of its `/v` file (site-version.ts); previews and demos do not.
    siteData: options.version && !editor ? { ...siteData, v: siteDataVersion(JSON.stringify(siteData)) } : siteData,
    fontLinks: template.id !== "classic" ? template.preloads : language === "ar" ? arabicFontLinks : editor ? selfHostedFontLinks : selfHostedFontPreloads,
    ...(editor ? {} : { firstScreenPreload: siteFirstScreenPreloads(pageModel) }),
    ...(editor || !catalogEnabled ? {} : { revealPreloads: siteRevealPreloads(siteData) }),
    scripts: editor ? editorScripts : bundle ? [FIRST_VIEW_BUNDLE] : customerFirstViewScripts,
    ...(bundle ? { head: [] } : {}),
    deferScripts: !editor,
    fontSheetInBody: !editor && language !== "ar" && template.id === "classic",
    language, editor,
    htmlAttrs: asGuests ? guestAttrs(samples!.sections, sampleCatalog) : sampleCatalog ? ' data-edit-sample-catalog="true"' : "",
    palette,
    templateVars: template.vars,
    templateStyle: template.style + sitePriceStyle(options.siteTemplateId, siteData.currency), templateFonts: template.fontStyle,
  });
}

/** The slice-1 verbatim page for pixel comparison. The raw-abs class restores the absolute prototype layout. */
export function renderSitePageRaw(): string {
  return documentShell({
    title: "Northside Coffee – Profile",
    bodyClass: ' class="raw-abs"',
    body: sitePreloaderMarkup + '<!-- site stylesheet -->' + siteBodyProfileRawMarkup.replace('<div class="app">', '<div class="app">' + appFitScript) + siteBodyOverlaysMarkup,
    siteData: siteDataFixture,
    fontLinks: selfHostedFontLinks,
    scripts: bodyScripts,
  });
}
