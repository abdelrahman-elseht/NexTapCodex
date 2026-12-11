// Bound footer and brand-bar templates of the site page, plus the footer host the scripts fill from #footer-tpl.
// The footer follows final-next: profile actions and social icons on one row, the wordmark from the business name, and the bottom line with the NexTap logo.
// Excludes the page sections (site-profile-top.ts, site-profile-bands.ts) and the raw comparison page (site-body-profile-raw.ts).
import { escapeHtml, safeHref, type BusinessProfileViewModel } from "../profile-view-model";
import { socialPlatform } from "../../domain/profile-tracking";
import { publicMarks, sectionAttrs, type EditorMarks } from "./site-editor-marks";
import { siteCopy } from "./site-copy";
import { analyticsAttr, siteIconSrc } from "./site-profile-helpers";

const actionGlyphs = {
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
  save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>',
  directions: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
};

// Built-in glyphs for the platforms final-next draws; any other platform uses the owner's icon file.
const socialGlyphs: Record<string, string> = {
  instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 3c.4 2.9 2.4 4.9 5.5 5.2"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z"/></svg>',
};

/** One profile action: the glyph beside its label. `attrs` carries the action's hook (share) or analytics attribute. */
function footerAction(href: string, glyph: string, label: string, attrs = ""): string {
  return `<li><a href="${href}" class="footer-action"${attrs}>${glyph}<span>${escapeHtml(label)}</span></a></li>`;
}

/** Social icons from the owner's links; a link with neither a built-in glyph nor an icon file is left out. */
function footerSocials(model: BusinessProfileViewModel, copy: (key: string) => string): string {
  const items = model.socialLinks.flatMap((link) => {
    const platform = socialPlatform({ href: link.href, icon: link.label });
    const icon = siteIconSrc(link.icon);
    const glyph = socialGlyphs[platform] ?? (icon ? `<img src="${escapeHtml(icon)}" alt="">` : "");
    if (!glyph) return [];
    return [`<li><a href="${safeHref(link.href)}" aria-label="${escapeHtml(link.label)}" class="footer-social"${analyticsAttr(model.analyticsActions, `social:${platform}`)}>${glyph}</a></li>`];
  });
  return items.length ? `<ul aria-label="${escapeHtml(copy("Social links"))}" class="footer-socials">${items.join("")}</ul>` : "";
}

export function renderSiteFrame(model: BusinessProfileViewModel): string {
  const copy = siteCopy(model.language);
  // The wordmark is the business name's first Latin word in capitals (NORTHSIDE for "Northside Coffee"), on Arabic pages too.
  // A name with no Latin letters uses the Arabic rule: Arabic names put the category first ("مقهى نورثسايد"), so the last word is the wordmark,
  // stretched rather than letter-spaced so the glyphs stay joined.
  const names = model.brandName.trim().split(/\s+/);
  const isArabic = model.language === "ar";
  const latinWord = names.find((name) => /[A-Za-z]/.test(name));
  const arabicWordmark = isArabic && latinWord === undefined;
  const wordmark = escapeHtml((latinWord ?? (isArabic ? names[names.length - 1] : names[0]) ?? "").toUpperCase());
  const vcard = model.contact.vcard?.trim();
  return [
    '<!-- The gradient for the footer wordmark, written once (every footer copy points at it). -->',
    '<svg width="0" height="0" focusable="false" aria-hidden="true" style="position:absolute">',
    '  <defs>',
    '    <linearGradient id="fwr-fade" x1="0" y1="1" x2="0" y2="0">',
    '      <stop offset="0" stop-color="#f8f4ec" stop-opacity="0.45"/>',
    '      <stop offset="1" stop-color="#f8f4ec" stop-opacity="1"/>',
    '    </linearGradient>',
    '  </defs>',
    '</svg>',
    '<!-- The footer, written once. Every page with a [data-footer] slot gets a copy of it. -->',
    '<template id="footer-tpl">',
    '  <footer class="footer">',
    '    <div class="footer-top" data-reveal>',
    `      <ul class="footer-actions" aria-label="${escapeHtml(copy("Profile"))}">`,
    `        ${footerAction("#", actionGlyphs.share, copy("Share profile"), ` data-share-profile data-copied="${escapeHtml(copy("Link copied"))}"`)}`,
    `        ${footerAction(vcard ? safeHref(vcard) : "#", actionGlyphs.save, copy("Save contact"), vcard ? analyticsAttr(model.analyticsActions, "vcard") : "")}`,
    `        ${footerAction(safeHref(model.actions.directions), actionGlyphs.directions, copy("Get directions"))}`,
    "      </ul>",
    `      ${footerSocials(model, copy)}`,
    "    </div>",
    `    <p aria-hidden="true" class="footer-word" data-reveal>`,
    '      <svg viewBox="0 0 1000 152" focusable="false">',
    `        <text transform="translate(0 150) scale(1 1.26)" textLength="1000" lengthAdjust="${arabicWordmark ? "spacingAndGlyphs" : "spacing"}">${wordmark}</text>`,
    "      </svg>",
    "    </p>",
    '    <div class="footer-bottom" data-reveal>',
    '      <div class="footer-meta">',
    `        <p class="footer-notice">© ${new Date().getFullYear()}</p>`,
    `        <p class="footer-powered">${escapeHtml(copy("Powered by"))} <svg class="footer-powered-logo" width="104" height="11" viewBox="0 0 104 11" preserveAspectRatio="none" data-asset-icon="nextap-logo" role="img" aria-label="NexTap"></svg></p>`,
    "      </div>",
    "    </div>",
    "  </footer>",
    "</template>",
    '<!-- The brand bar, written once. Every page with a [data-brandbar] slot gets a copy of it. -->',
    '<template id="brandbar-tpl">',
    '  <header class="brandbar">',
    `    <p dir="auto" class="brand-name">${escapeHtml(model.brandName)}</p>`,
    "  </header>",
    "</template>",
  ].join("\n");
}

/** Footer host placed after the payment band; the footer template is cloned into it by the page scripts. */
export function siteFooterHost(ed: EditorMarks = publicMarks): string {
  return `<div class="footer-host" id="footer-host" data-footer${sectionAttrs(ed, "profile-footer")}></div>`;
}
