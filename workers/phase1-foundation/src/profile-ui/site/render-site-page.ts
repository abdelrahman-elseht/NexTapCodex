// Renders the owner prototype public page as one HTML document: head, body, and script order.
// Owns the shell only. The bound page (renderSitePage) takes BusinessProfileViewModel; the raw page (renderSitePageRaw) is the slice-1 verbatim copy kept for pixel comparison.
// Body markup lives in site-body-profile.ts (bound) and site-body-profile-raw.ts (raw); CSS and scripts are static files under public/profile-assets/site.
// An Arabic page (model language "ar") is the same document with dir="rtl", site-rtl.css, Tajawal, and the Arabic copy.

import { siteBodyOverlaysMarkup } from "./site-body-overlays";
import { siteBodyProfileRawMarkup } from "./site-body-profile-raw";
import { sitePreloaderMarkup } from "./site-body-preloader";
import { renderSiteProfileBody } from "./site-body-profile";
import type { BusinessProfileViewModel } from "../profile-view-model";
import { escapeHtml } from "../profile-view-model";
import { renderSiteDataScript, siteCatalogData, type SiteData } from "./site-data";
import { siteDataFixture } from "./site-data-fixture";
import { siteDataFixtureAr } from "./site-demo-ar";
import { sitePageData } from "./site-page-data";
import { siteCartSettings } from "./site-cart-settings";
import type { PublishedCatalog } from "../../domain/catalog";
import { withEditorSamples } from "./site-editor-samples";
import { publicMarks, type EditorMarks } from "./site-editor-marks";
import { SITE_COPY_AR, localizeStaticMarkup, siteCopy, type SiteCopyLanguage } from "./site-copy";

const siteAssetBase = "/profile-assets/site";

// Same order and placement as the prototype: head scripts run before the body is parsed, body scripts run at the end of the body.
// Classic scripts without defer keep the prototype's synchronous execution order.
const headScripts = ["select-pill", "flow-number"];
// catalog-data.js maps the embedded site data (site-data.ts) for catalog.js, so it runs first.
// The bound page adds the preloader gate and the service worker registration after the prototype scripts.
// profile-cart-routing.js (shared with the old public cart: charge arithmetic and the WhatsApp URL) and cart-order.js run before cart.js.
const bodyScripts = ["catalog-data", "catalog", "shell", "/profile-assets/profile-cart-routing.js", "cart-order", "pager-request", "cart", "scroll-thumb", "morph-dialog", "windows", "faq", "services", "decode"];
const boundScripts = [...bodyScripts, "preloader-gate", "sw-register"];
// The owner preview adds editor-cart-sample.js before cart.js (a sample cart line) and editor-marks.js after the prototype's scripts (catalog markers), and the bridge from the editor folder.
const editorScripts = ["catalog-data", "catalog", "editor-cart-sample", ...bodyScripts.slice(2), "editor-marks", "preloader-gate", "sw-register"];

// The prototype's Google Fonts files, self-hosted in site/fonts (fonts.css is Google's CSS with local URLs). Only the first-screen Latin faces are preloaded.
const selfHostedFontsCss = `${siteAssetBase}/fonts/fonts.css`;
const preloadedFonts = [`${siteAssetBase}/fonts/open-sans-latin-400.woff2`, `${siteAssetBase}/fonts/poppins-latin-600.woff2`, `${siteAssetBase}/fonts/instrument-sans-latin-500.woff2`];
// The raw comparison page keeps the prototype's own Google Fonts request, so its pixels stay comparable with the prototype.
const googleFontLinks = [
  '<link rel="preconnect" href="https://fonts.googleapis.com">',
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
  '<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@500;600&family=Open+Sans:wght@400;600&family=Poppins:wght@500;600&display=swap" rel="stylesheet">',
];
const selfHostedFontLinks = [
  ...preloadedFonts.map((href) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin>`),
  `<link rel="stylesheet" href="${selfHostedFontsCss}">`,
];
// Arabic pages use Tajawal (the repo's profile font, with Arabic and Latin ranges) for all text, so only its two faces load.
const arabicFontLinks = ["/profile-assets/fonts/tajawal-400-500.454b613ecb352497.woff2", "/profile-assets/fonts/tajawal-600-700.af75b068ceb5b62b.woff2"]
  .map((href) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin>`);
const arabicStylesheet = `${siteAssetBase}/site-rtl.css`;

// a name starting with "/" is a shared public script (path as given); any other name is a file of the site folder
const scriptTag = (name: string) => `<script src="${name.startsWith("/") ? name : `${siteAssetBase}/${name}.js`}"></script>`;

interface ShellOptions {
  title: string;
  bodyClass: string;
  body: string;
  siteData: SiteData;
  fontLinks: string[];
  scripts: string[];
  language?: SiteCopyLanguage;
  editor?: boolean;
  /** Extra attributes on the html element (editor only: the catalog sample flag). */
  htmlAttrs?: string;
}

function documentShell({ title, bodyClass, body, siteData, fontLinks, scripts, language = "en", editor = false, htmlAttrs = "" }: ShellOptions): string {
  const rtl = language === "ar";
  return [
    "<!DOCTYPE html>",
    `<html lang="${language}"${rtl ? ' dir="rtl"' : ""}${editor ? ' data-nextap-editor="true"' : ""}${htmlAttrs}>`,
    "<head>",
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${title}</title>`,
    ...fontLinks,
    `<link rel="stylesheet" href="${siteAssetBase}/site.css">`,
    ...(rtl ? [`<link rel="stylesheet" href="${arabicStylesheet}">`] : []),
    ...(editor ? ['<link rel="stylesheet" href="/profile-assets/editor/editor-bridge.css">'] : []),
    ...(editor ? ['<script src="/profile-assets/editor/editor-bridge.js" defer></script>'] : []),
    ...headScripts.map(scriptTag),
    "</head>",
    `<body${bodyClass}>`,
    body,
    renderSiteDataScript(siteData),
    ...scripts.map(scriptTag),
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/** The bound page: profile sections and page values come from the view model. */
export function siteDataForProfile(model: BusinessProfileViewModel, catalog?: PublishedCatalog | null, publicPageSlug: string | null = null): SiteData {
  const language: SiteCopyLanguage = model.language === "ar" ? "ar" : "en";
  const base = language === "ar" ? siteDataFixtureAr : siteDataFixture;
  const copy = language === "ar" ? SITE_COPY_AR : {};
  const page = sitePageData(model);
  const settings = siteCartSettings(model);
  if (catalog === undefined) return { ...base, language, copy, settings, page, publicPageSlug };
  return { ...base, ...siteCatalogData(catalog, model.liveOffers), ...(model.catalogMedia ? { media: model.catalogMedia } : {}), language, copy, settings, page, publicPageSlug };
}

/** Editor markers on the static cart screens (their contents are rendered by cart.js). */
/** Arabic: the bottom tabs mirror (Home on the right). Each tab keeps its offset on the right edge (see inlineStart). */
function mirrorTabbar(overlays: string): string {
  return overlays.replace(/<nav class="tabbar"[\s\S]*?<\/nav>/, (nav) => nav.replace(/style="left:/g, 'style="right:'));
}

function editorOverlays(overlays: string): string {
  return overlays
    .replace('id="cart-receive"', 'id="cart-receive" data-edit-section="order-modes"')
    .replace('id="cart-summary"', 'id="cart-summary" data-edit-section="order-charges"');
}

export function renderSitePage(model: BusinessProfileViewModel, options: { editor?: boolean; siteData?: SiteData; catalog?: PublishedCatalog | null; publicPageSlug?: string | null } = {}): string {
  const editor = options.editor === true;
  const language: SiteCopyLanguage = model.language === "ar" ? "ar" : "en";
  const copy = siteCopy(language);
  const catalogEnabled = model.catalogEnabled !== false && model.presentation?.preset.sections.catalog !== false;
  const cartEnabled = catalogEnabled && model.presentation?.preset.sections.cart !== false;
  // The owner preview shows example content for empty sections and an empty catalog; the public page never does.
  const samples = editor ? withEditorSamples(model) : null;
  const pageModel = samples?.model ?? model;
  const marks: EditorMarks = samples ? { on: true, samples: samples.sections, hidden: new Set() } : publicMarks;
  const sampleCatalog = editor && catalogEnabled && !(options.catalog?.products.length);
  const catalogLabel = language === "ar" ? `${model.businessName} ${copy("Catalog")}` : `${model.businessName} catalog`;
  let overlays = localizeStaticMarkup(siteBodyOverlaysMarkup, language).replace('aria-label="Northside Coffee catalog"', `aria-label="${escapeHtml(catalogLabel)}"`);
  if (language === "ar") overlays = mirrorTabbar(overlays);
  if (editor) overlays = editorOverlays(overlays);
  if (!catalogEnabled) overlays = overlays.replace('<div class="page" id="page-catalog">', '<div class="page" id="page-catalog" hidden>')
    .replace('<button class="tab" type="button" data-index="1"', '<button class="tab" type="button" hidden data-index="1"');
  if (!cartEnabled) overlays = overlays.replace('<div class="page" id="page-cart">', '<div class="page" id="page-cart" hidden>')
    .replace('<button class="tab" type="button" data-index="2"', '<button class="tab" type="button" hidden data-index="2"');
  const profileTitle = language === "ar" ? copy("Profile") : "Profile";
  return documentShell({
    title: `${escapeHtml(model.businessName)} – ${profileTitle}`,
    bodyClass: "",
    body: renderSiteProfileBody(pageModel, { preloader: !editor, marks }) + overlays,
    siteData: options.siteData ?? (sampleCatalog ? siteDataForProfile(pageModel, undefined, options.publicPageSlug ?? null) : siteDataForProfile(pageModel, options.catalog, options.publicPageSlug ?? null)),
    fontLinks: language === "ar" ? arabicFontLinks : selfHostedFontLinks,
    scripts: editor ? editorScripts : boundScripts,
    language,
    editor,
    htmlAttrs: sampleCatalog ? ' data-edit-sample-catalog="true"' : "",
  });
}

/** The slice-1 verbatim page for pixel comparison. The raw-abs class restores the absolute prototype layout. */
export function renderSitePageRaw(): string {
  return documentShell({
    title: "Northside Coffee – Profile",
    bodyClass: ' class="raw-abs"',
    body: sitePreloaderMarkup + siteBodyProfileRawMarkup + siteBodyOverlaysMarkup,
    siteData: siteDataFixture,
    fontLinks: googleFontLinks,
    scripts: bodyScripts,
  });
}
