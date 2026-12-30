// Bound footer and brand-bar templates of the site page, plus the footer host the scripts fill from #footer-tpl.
// The footer follows final-next: profile actions and social icons on one row, the business name across the full width, and the bottom line with the NexTap logo.
// Excludes the page sections (site-profile-top.ts, site-profile-bands.ts).
import { escapeHtml, safeHref, type BusinessProfileViewModel } from "../profile-view-model";
import { socialPlatform } from "../../domain/profile-tracking";
import { defaultFooterWord } from "../../domain/profile-labels";
import { publicMarks, sectionAttrs, type EditorMarks } from "./site-editor-marks";
import { pageCopy } from "./site-copy";
import { analyticsAttr, siteIconSrc } from "./site-profile-helpers";
import { contactEntries, contactHref, hasContactList, isPaymentKind, kindName } from "../../domain/profile-contacts";
import { footerLines, headingFace, type FooterLine, type HeadingFace } from "./heading-fit";
import { contactIconSvg } from "../../domain/profile-contact-icons";
import { hasSomethingToSave } from "./site-saved-contact";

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

/** A label of three words or more, joined into the two most even lines: the footer breaks a label at its spaces (site.css). */
function twoLines(label: string): string {
  const words = label.split(" ");
  if (words.length < 3) return label;
  const joined = words.slice(1).map((_, at) => [words.slice(0, at + 1), words.slice(at + 1)].map((line) => line.join("\u00a0")));
  const longest = (lines: string[]) => Math.max(...lines.map((line) => line.length));
  return joined.sort((a, b) => longest(a) - longest(b))[0]!.join(" ");
}

/** One profile action: the glyph beside its label. `attrs` carries the action's hook (share) or analytics attribute. */
function footerAction(href: string, glyph: string, label: string, attrs = ""): string {
  return `<li><a href="${href}" class="footer-action"${attrs}>${glyph}<span>${escapeHtml(twoLines(label))}</span></a></li>`;
}

// WhatsApp in the footer's line style (its sprite mark has colors of its own).
const whatsappGlyph = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21l1.65-4.95A9 9 0 1 1 7.95 19.35z"/><path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1"/></svg>';

/** The icons the owner chose for the bottom of the page, once there is a list of numbers and links. */
function footerEntries(model: BusinessProfileViewModel): string[] {
  const language = model.language === "ar" ? "ar" : "en";
  return contactEntries(model).flatMap((entry) => {
    const href = contactHref(entry);
    if (!entry.footer || !href || isPaymentKind(entry.kind)) return [];
    const platform = socialPlatform({ href, icon: entry.kind });
    const drawn = contactIconSvg(entry.kind);
    const glyph = entry.kind === "whatsapp" ? whatsappGlyph : socialGlyphs[entry.kind]
      ?? drawn.replace("<svg ", drawn.includes('fill="currentColor"') ? '<svg class="ico-fill" ' : "<svg ");
    return [`<li><a href="${safeHref(href)}" aria-label="${escapeHtml(entry.name?.trim() || kindName(entry.kind, language))}" class="footer-social"${analyticsAttr(model.analyticsActions, `social:${platform}`)}>${glyph}</a></li>`];
  });
}

/** Social icons from the owner's links; a link with neither a built-in glyph nor an icon file is left out. */
function footerSocials(model: BusinessProfileViewModel, copy: (key: string) => string): string {
  const items = hasContactList(model) ? footerEntries(model) : model.socialLinks.flatMap((link) => {
    const platform = socialPlatform({ href: link.href, icon: link.label });
    const icon = siteIconSrc(link.icon);
    // no social platform is WhatsApp (its links count as "website"), and its icon file is dark on the dark footer
    const glyph = /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//.test(link.href) ? whatsappGlyph
      : socialGlyphs[platform] ?? (icon ? `<img src="${escapeHtml(icon)}" alt="">` : "");
    if (!glyph) return [];
    return [`<li><a href="${safeHref(link.href)}" aria-label="${escapeHtml(link.label)}" class="footer-social"${analyticsAttr(model.analyticsActions, `social:${platform}`)}>${glyph}</a></li>`];
  });
  return items.length ? `<ul aria-label="${copy("Social links")}" class="footer-socials">${items.join("")}</ul>` : "";
}

const EM = 100;

/**
 * One line of the big name as a drawing exactly as wide as the page: the browser sets the letters to the box's width (textLength), and
 * the box is already the width they take, so nothing is stretched out of shape and nothing is measured on the phone. `up` makes a long
 * line's letters taller, as the footer's word has always been; a short one is tall enough.
 * The box is as high as the line's own letters need, because .footer-word clips at its edge for the reveal: Latin capitals stand on the
 * baseline and fill it, Arabic reaches far below it (ج، ي، a kasra) and above it (أ, a shadda).
 * `stacked`: a face that piles joined letters upwards (بيت العجمي).
 */
function wordmarkLine({ text, width }: FooterLine, stacked: boolean): string {
  const arabic = /[\u0600-\u06FF]/.test(text), up = arabic || text.length < 6 ? 1 : 1.26;
  let above = /[À-Þ]/.test(text) ? 94 : 72, below = /[Q,;J]/.test(text) ? 14 : 1;
  if (arabic) {
    // that face's letters are tall even alone (ك), and ج ح خ م after a joined letter lift everything before them
    above = stacked && /[ئبت-خس-غف-نهيپچکگی][\u064B-\u065F]*[ج-خمچ]/.test(text) ? 196 : /[\u064B\u064C\u064E\u064F\u0651-\u0654]/.test(text) ? 150 : stacked ? 122 : 91;
    // ر ز و descend wherever they are; ج ع م ي and their kind only at the end of a word
    // a kasra under a letter that already hangs low, or a kasratan, goes lowest
    below = /\u064D|[ئج-خرزعغيچی]\u0651?\u0650/.test(text) ? 84 : /[\u0650\u064Dإرزژوؤ]|[ئج-خعغمىيچی](?![\u064B-\u065F]*[\u0621-\u064Aپچژکگی])/.test(text) ? 59 : 38;
  }
  const w = Math.round(width * EM), head = Math.round(above * up), foot = Math.round(below * up);
  // an Arabic line keeps its order beside a Latin word, inside the left-to-right drawing (site-rtl.css)
  const line = escapeHtml(arabic ? `\u2067${text}\u2069` : text);
  return `<svg viewBox="0 ${-head} ${w} ${head + foot}" focusable="false"><text${up === 1 ? "" : ` transform="scale(1 ${up})"`} textLength="${w}" lengthAdjust="spacingAndGlyphs">${line}</text></svg>`;
}

export function renderSiteFrame(model: BusinessProfileViewModel, stacked = false, face: HeadingFace = headingFace(model.language)): string {
  const copy = pageCopy(model);
  // The big word is the owner's footer word (labels.footerWord) when set, else the business name (domain/profile-labels.ts
  // defaultFooterWord): one or two words on one line, a longer name on two (heading-fit.ts footerLines), always the page's full width.
  const own = typeof model.labels?.footerWord === "string" ? model.labels.footerWord.trim() : "";
  const word = own ? own.toUpperCase() : defaultFooterWord(model.brandName);
  const vcard = model.contact.vcard?.trim();
  const note = model.footerText?.trim();
  return [
    '<!-- The gradient for the footer wordmark, written once (every footer copy points at it). -->',
    '<svg width="0" height="0" focusable="false" aria-hidden="true" style="position:absolute">',
    '  <defs>',
    '    <linearGradient id="fwr-fade" x1="0" y1="1" x2="0" y2="0">',
    '      <stop offset="0" style="stop-color:color-mix(in srgb,var(--white) 45%,var(--primary))"/>',
    '      <stop offset="1" style="stop-color:var(--white)"/>',
    '    </linearGradient>',
    '  </defs>',
    '</svg>',
    '<!-- The footer, written once. Every page with a [data-footer] slot gets a copy of it. -->',
    '<template id="footer-tpl">',
    '  <footer class="footer">',
    '    <div class="footer-top" data-reveal>',
    `      <ul class="footer-actions" aria-label="${escapeHtml(copy("Profile"))}">`,
    `        ${footerAction("#", actionGlyphs.share, copy("Share profile"), ` data-share-profile data-copied="${escapeHtml(twoLines(copy("Link copied")))}"`)}`,
    // an older page's card file, else shell.js does what "Add to contacts" does (the owner's list is newer than any file);
    // nothing to save, no link
    vcard && !hasContactList(model) ? `        ${footerAction(safeHref(vcard), actionGlyphs.save, copy("Save contact"), analyticsAttr(model.analyticsActions, "vcard"))}`
      : hasSomethingToSave(model) ? `        ${footerAction("#", actionGlyphs.save, copy("Save contact"), ` data-save-contact${vcard ? analyticsAttr(model.analyticsActions, "vcard") : ""}`)}` : "",
    `        ${footerAction(safeHref(model.actions.directions), actionGlyphs.directions, copy("Get directions"))}`,
    "      </ul>",
    `      ${footerSocials(model, copy)}`,
    "    </div>",
    `    <p aria-hidden="true" class="footer-word" data-reveal>`,
    `      ${footerLines(word, face).map((line) => wordmarkLine(line, stacked)).join("")}`,
    "    </p>",
    '    <div class="footer-bottom" data-reveal>',
    note ? `      <p dir="auto" class="footer-text">${escapeHtml(note)}</p>` : "",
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
