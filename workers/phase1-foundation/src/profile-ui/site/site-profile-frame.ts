// Bound footer and brand-bar templates of the site page, plus the footer host the scripts fill from #footer-tpl.
// The payment disclaimer is removed (owner decision), so the footer holds only the share/save/directions row and the NexTap logo.
// Excludes the page sections (site-profile-top.ts, site-profile-bands.ts) and the raw comparison page (site-body-profile-raw.ts).
import { escapeHtml } from "../profile-view-model";
import { publicMarks, sectionAttrs, type EditorMarks } from "./site-editor-marks";
import { siteCopy } from "./site-copy";

export function renderSiteFrame(brandName: string, language: string = "en"): string {
  const copy = siteCopy(language);
  return [
    '<!-- The footer, written once. Every page with a [data-footer] slot gets a copy of it. -->',
    '<template id="footer-tpl">',
    '  <footer class="footer">',
    '    <div class="footer-row">',
    `      <p>${copy("Share profile   ·   Save contact   ·   Get directions")}</p>`,
    '      <span class="footer-logo" role="img" aria-label="NexTap"></span>',
    "    </div>",
    "  </footer>",
    "</template>",
    '<!-- The brand bar, written once. Every page with a [data-brandbar] slot gets a copy of it. -->',
    '<template id="brandbar-tpl">',
    '  <header class="brandbar">',
    `    <p class="brand-name">${escapeHtml(brandName)}</p>`,
    "  </header>",
    "</template>",
  ].join("\n");
}

/** Footer host placed after the payment band; the footer template is cloned into it by the page scripts. */
export function siteFooterHost(ed: EditorMarks = publicMarks): string {
  return `<div class="footer-host" id="footer-host" data-footer${sectionAttrs(ed, "profile-footer")}></div>`;
}
