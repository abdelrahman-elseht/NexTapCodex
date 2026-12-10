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

export function renderSiteProfileBody(model: BusinessProfileViewModel, options: { preloader?: boolean; marks?: EditorMarks } = {}): string {
  const marks = options.marks ?? publicMarks;
  const copy = siteCopy(model.language);
  const analyticsPage = model.analyticsPageId ? ` data-analytics-page-id="${escapeHtml(model.analyticsPageId)}"` : "";
  return [
    options.preloader === false ? "" : sitePreloaderGatedMarkup,
    '<!-- site stylesheet -->',
    renderSiteFrame(model.brandName, model.language),
    '<div class="app">',
    '<div class="stage">',
    '<div class="page" id="page-home">',
    `<main class="screen" aria-label="${escapeHtml(copy("{name} profile", { name: model.businessName }))}"${analyticsPage}>`,
    renderSiteTop(model, marks),
    renderSiteBands(model, marks),
    siteFooterHost(marks),
    "",
  ].join("\n");
}
