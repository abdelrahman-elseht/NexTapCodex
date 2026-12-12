// Bound profile page body: preloader, app and page frame, profile top, section bands, footer host. Data comes from BusinessProfileViewModel.
// Opens the screen that site-body-overlays.ts closes. Markup follows the prototype; raw copy and overlays live in their own files.
// Excludes the catalog, cart and sheet markup (site-body-overlays.ts) and script tags (render-site-page.ts).
import { escapeHtml } from "../profile-view-model";
import type { BusinessProfileViewModel } from "../profile-view-model";
import { sitePreloaderGatedMarkup } from "./site-body-preloader";
import { renderSiteFrame, siteFooterHost } from "./site-profile-frame";
import { publicMarks, type EditorMarks } from "./site-editor-marks";
import { renderSiteBands } from "./site-profile-bands";
import { renderSiteTop } from "./site-profile-top";
import { siteCopy } from "./site-copy";
import { siteImageSrc } from "./site-profile-helpers";

// Sizes the 390px app to the screen as soon as it opens, before the first paint. shell.js does the same (and keeps it
// on resize), but it is deferred, so a reload painted the page at the wrong size and height first and then snapped.
const appFitScript = "<script>(() => { const a = document.currentScript.parentElement, w = innerWidth, z = w <= 500 ? w / 390 : 1;"
  + " a.dataset.scale = z; a.style.zoom = z; a.style.height = innerHeight / z + 'px'; a.style.left = w / (2 * z) - 195 + 'px'; })();</script>";

// Pull-to-refresh sign (shell.js): sits in the gap that opens above the page as it is pulled down, under the page layer.
// Its wording follows the pull: pull down, release to refresh, release to cancel (pulled back up), refreshing.
function pullToRefreshMarkup(copy: ReturnType<typeof siteCopy>): string {
  const word = (key: string) => escapeHtml(copy(key));
  return `<div class="ptr" aria-hidden="true" data-pull="${word("Pull down to refresh")}" data-release="${word("Release to refresh")}"`
    + ` data-cancel="${word("Release to cancel")}" data-busy="${word("Refreshing…")}">`
    + '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/></svg><span></span></div>';
}

/** A short mark of what a guest sees first: the name, cover, logo, language and which quick-action tiles show. The intro
 * gate (site-body-preloader.ts) plays the intro once more when it changes (owner, Dec 12: replay for a change a guest
 * would notice, not for small edits). Open status, rating, hours and the sections below are left out on purpose. */
export function firstScreenLook(model: BusinessProfileViewModel): string {
  const parts = [model.businessName, model.language, siteImageSrc(model.mediaBasePath, model.cover), siteImageSrc(model.mediaBasePath, model.logo),
    model.contact.phone.trim() ? "call" : "", model.contact.whatsapp ? "whatsapp" : "", model.actions.reviews ? "reviews" : "", model.wifi ? "wifi" : ""];
  let hash = 0x811c9dc5;
  for (const char of parts.join("\u0000")) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  return (hash >>> 0).toString(36);
}

export function renderSiteProfileBody(model: BusinessProfileViewModel, options: { preloader?: boolean; marks?: EditorMarks } = {}): string {
  const marks = options.marks ?? publicMarks;
  const copy = siteCopy(model.language);
  const analyticsPage = model.analyticsPageId ? ` data-analytics-page-id="${escapeHtml(model.analyticsPageId)}"` : "";
  return [
    options.preloader === false ? "" : sitePreloaderGatedMarkup.replace('<div id="preloader" hidden', `<div id="preloader" hidden data-look="${firstScreenLook(model)}"`),
    '<!-- site stylesheet -->',
    renderSiteFrame(model),
    '<div class="app">',
    appFitScript,
    '<div class="stage">',
    pullToRefreshMarkup(copy),
    '<div class="page" id="page-home">',
    `<main class="screen" aria-label="${escapeHtml(copy("{name} profile", { name: model.businessName }))}"${analyticsPage}>`,
    renderSiteTop(model, marks),
    renderSiteBands(model, marks),
    siteFooterHost(marks),
    "",
  ].join("\n");
}
