// Bound profile page body: preloader, app and page frame, profile top, section bands, footer host. Data comes from BusinessProfileViewModel.
// Opens the screen that site-body-overlays.ts closes. Markup follows the prototype; raw copy and overlays live in their own files.
// Excludes the catalog, cart and sheet markup (site-body-overlays.ts) and script tags (render-site-page.ts).
import { escapeHtml } from "../profile-view-model";
import type { BusinessProfileViewModel } from "../profile-view-model";
import { sitePreloaderGatedMarkup } from "./site-body-preloader";
import { renderSiteFrame, siteFooterHost } from "./site-profile-frame";
import { publicMarks, type EditorMarks } from "./site-editor-marks";
import { renderSiteBands } from "./site-profile-bands";
import { buttonEntries, renderHomeCap, renderSiteTop } from "./site-profile-top";
import { hasContactList } from "../../domain/profile-contacts";
import { headingFace } from "./heading-fit";
import { pageCopy } from "./site-copy";
import { siteImageSrc } from "./site-profile-helpers";

// Sizes the 390px app to the screen as soon as it opens, before the first paint, and leaves the same fit as self.nxFit
// for shell.js (deferred), which runs it again on resize. Phones get their full width: up to 600px wide, or any touch
// screen under 700px on its short side held upright (owner, Dec 13: Samsung Internet reported a wide window and showed
// the tablet column). The width is the layout width, which a zoomed-out window does not change. Tablets and desktops get
// a centred column scaled to the screen's height (1x to 1.5x) on the brand backdrop (html.is-wide, site.css).
export const appFitScript = "<script>(() => { const a = document.currentScript.parentElement; (self.nxFit = () => {"
  + " const e = document.documentElement, w = e.clientWidth || innerWidth, h = innerHeight * Math.min(1, w / innerWidth),"
  + " z = w <= 600 || (matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 700 && w <= h) ? w / 390"
  + " : Math.min(w / 390, Math.max(1, Math.min(1.5, h / 760)));"
  + " a.dataset.scale = z; a.style.zoom = z; a.style.height = h / z + 'px'; a.style.left = w / (2 * z) - 195 + 'px';"
  + " e.classList.toggle('is-wide', w > 390 * z + 2); })(); })();</script>";

// Pull-to-refresh sign (shell.js): sits in the gap that opens above the page as it is pulled down, under the page layer.
// Its wording follows the pull: pull down, release to refresh, release to cancel (pulled back up), refreshing.
function pullToRefreshMarkup(copy: ReturnType<typeof pageCopy>): string {
  const word = (key: string) => escapeHtml(copy(key));
  return `<div class="ptr" aria-hidden="true" data-pull="${word("Pull down to refresh")}" data-release="${word("Release to refresh")}"`
    + ` data-cancel="${word("Release to cancel")}" data-busy="${word("Refreshing…")}">`
    + '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/></svg><span></span></div>';
}

/** A short mark of what a guest sees first: the name, cover, logo, language and which quick-action tiles show. The intro
 * gate (site-body-preloader.ts) plays the intro once more when it changes (owner, Dec 12: replay for a change a guest
 * would notice, not for small edits). Open status, rating, hours and the sections below are left out on purpose.
 * RELEASE_LOOK covers what only our code changes, Home and the menu alike, with one mark, so a release plays it once and not
 * once for each: give it a new value in a release that redraws much of either, so its new files load behind the intro (owner,
 * Dec 29). */
const RELEASE_LOOK = "2026-12-29 menu";
export function firstScreenLook(model: BusinessProfileViewModel): string {
  const parts = [RELEASE_LOOK, model.businessName, model.language, siteImageSrc(model.mediaBasePath, model.cover), siteImageSrc(model.mediaBasePath, model.logo),
    model.contact.phone.trim() ? "call" : "", model.contact.whatsapp ? "whatsapp" : "", model.actions.reviews ? "reviews" : "", model.wifi ? "wifi" : "",
    // the owner's own buttons, once there is a list; a page without one keeps its mark
    ...(hasContactList(model) ? buttonEntries(model).map((entry) => `${entry.kind}:${entry.name ?? ""}`) : [])];
  let hash = 0x811c9dc5;
  for (const char of parts.join("\u0000")) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  return (hash >>> 0).toString(36);
}

export function renderSiteProfileBody(model: BusinessProfileViewModel, options: { preloader?: boolean; marks?: EditorMarks; introStyle?: string; stackedArabic?: boolean | undefined; template?: string } = {}): string {
  const marks = options.marks ?? publicMarks;
  const copy = pageCopy(model);
  const face = headingFace(model.language, options.template);
  const analyticsPage = model.analyticsPageId ? ` data-analytics-page-id="${escapeHtml(model.analyticsPageId)}"` : "";
  return [
    // introStyle: a template's fit of the intro word and counter, right after the intro's own style (same first paint)
    options.preloader === false ? "" : sitePreloaderGatedMarkup.replace('<div id="preloader" hidden', `${options.introStyle ?? ""}<div id="preloader" hidden data-look="${firstScreenLook(model)}"`),
    '<!-- site stylesheet -->',
    renderSiteFrame(model, options.stackedArabic, face),
    '<div class="app">',
    appFitScript,
    '<div class="stage">',
    pullToRefreshMarkup(copy),
    '<div class="page" id="page-home">',
    marks.on ? "" : renderHomeCap(model),
    `<main class="screen" aria-label="${escapeHtml(copy("{name} profile", { name: model.businessName }))}"${analyticsPage}>`,
    renderSiteTop(model, marks, face),
    renderSiteBands(model, marks, face),
    siteFooterHost(marks),
    "",
  ].join("\n");
}
