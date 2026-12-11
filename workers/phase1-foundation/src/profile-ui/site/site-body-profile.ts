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

// Sizes the 390px app to the screen as soon as it opens, before the first paint. shell.js does the same (and keeps it
// on resize), but it is deferred, so a reload painted the page at the wrong size and height first and then snapped.
const appFitScript = "<script>(() => { const a = document.currentScript.parentElement, w = innerWidth, z = w <= 500 ? w / 390 : 1;"
  + " a.dataset.scale = z; a.style.zoom = z; a.style.height = innerHeight / z + 'px'; a.style.left = w / (2 * z) - 195 + 'px'; })();</script>";

export function renderSiteProfileBody(model: BusinessProfileViewModel, options: { preloader?: boolean; marks?: EditorMarks } = {}): string {
  const marks = options.marks ?? publicMarks;
  const copy = siteCopy(model.language);
  const analyticsPage = model.analyticsPageId ? ` data-analytics-page-id="${escapeHtml(model.analyticsPageId)}"` : "";
  return [
    options.preloader === false ? "" : sitePreloaderGatedMarkup,
    '<!-- site stylesheet -->',
    renderSiteFrame(model),
    '<div class="app">',
    appFitScript,
    '<div class="stage">',
    '<div class="page" id="page-home">',
    `<main class="screen" aria-label="${escapeHtml(copy("{name} profile", { name: model.businessName }))}"${analyticsPage}>`,
    renderSiteTop(model, marks),
    renderSiteBands(model, marks),
    siteFooterHost(marks),
    "",
  ].join("\n");
}
