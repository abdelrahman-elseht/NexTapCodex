// Bound profile top of the site page: brand bar, hero (logo, name, location, open status, rating), Add to contacts, update banner, quick actions.
// Markup follows the prototype (site-body-profile-raw.ts); all text and links come from BusinessProfileViewModel. Editor markers come from site-editor-marks.ts.
// Excludes the section bands (site-profile-bands.ts) and the footer (site-profile-frame.ts).
import { escapeHtml, safeHref } from "../profile-view-model";
import type { BusinessProfileViewModel } from "../profile-view-model";
import { analyticsAttr, inlineStart, openStatusText, siteGlyph, siteImageSources, siteLargeImageSrc, sitePicture, sitePreviewClass, sitePreviewStyle } from "./site-profile-helpers";
import { publicMarks, sectionAttrs, type EditorMarks } from "./site-editor-marks";
import { pageCopy, type SiteCopyLanguage } from "./site-copy";
import { openingScheduleData } from "./opening-schedule";
import { LANGUAGE_SWITCH_ROOM, renderLanguageSwitch } from "./site-language-switch";

const quickSlot = 72;   // the prototype's tile pitch: 68px tiles with 4px gaps
const quickTileWidth = 68;
const quickRowWidth = 358;   // .qa-row's width

// With the language switch on, the name's box gives the switch its room at the end of the bar.
function brandBar(name: string, language: SiteCopyLanguage, switchHref: string | null): string {
  const align = language === "ar" ? "right" : "left";
  const width = 358 - (switchHref ? LANGUAGE_SWITCH_ROOM : 0);
  const toggle = switchHref ? renderLanguageSwitch(language, switchHref) : "";
  return `<header class="site-head"><p dir="auto" class="abs os-sb body-lg site-brand-name" style="${inlineStart(language)}:16px; top:20.5px; width:${width}px; color:var(--white); text-align:${align};">${escapeHtml(name)}</p>${toggle}</header>`;
}

// Two lines: the first word, then the rest. The second line keeps the prototype's "Coffee" box (left 18.79px, width 352.63px).
function heroName(businessName: string): string {
  const [first = "", ...rest] = businessName.trim().split(/\s+/);
  if (!rest.length) return `<span dir="auto" class="site-hero-line">${escapeHtml(first)}</span>`;
  return `<span dir="auto" class="site-hero-line">${escapeHtml(first)}</span><span dir="auto" class="site-hero-line site-hero-line-2">${escapeHtml(rest.join(" "))}</span>`;
}

function heroRows(model: BusinessProfileViewModel): string {
  const copy = pageCopy(model);
  const rows: string[] = [];
  if (model.location) {
    rows.push(`<div class="site-hero-row">${siteGlyph("location", "site-hero-icon")}<p dir="auto" class="os-rg body site-hero-text">${escapeHtml(model.location)}</p></div>`);
  }
  // With usable hours the line carries them (data-hours) and open-status.js writes it from the café's clock; the owner's
  // text is only what shows before that script runs. Both spans are always there so the script can fill either.
  const hours = openingScheduleData(model);
  if (model.openStatus || hours) {
    const { status, detail } = openStatusText(model.openStatus, copy);
    const data = hours ? ` data-hours="${escapeHtml(JSON.stringify(hours))}"` : "";
    const detailHtml = detail || hours ? ` <span dir="auto" class="os-rg caption"${detail ? "" : " hidden"}>${escapeHtml(detail)}</span>` : "";
    rows.push(`<div class="site-hero-row">${siteGlyph("time", "site-hero-icon")}<p class="site-hero-text body"${data}><span dir="auto" class="os-sb body">${escapeHtml(status)}</span>${detailHtml}</p></div>`);
  }
  if (model.rating) {
    // the rating sits in the same column as the location and hours lines (owner, Dec 14)
    rows.push(`<div class="site-hero-row site-hero-rating">${siteGlyph("star", "site-hero-icon")}<p class="os-rg body site-hero-text">${escapeHtml(model.rating)}</p></div>`);
  }
  return rows.length ? `<div class="site-hero-meta">${rows.join("")}</div>` : "";
}

// A tap on the logo grows it into a window (morph-dialog.js) that shows the logo's larger file. The logo stays a plain
// image in the owner preview, where a tap opens the business details editor instead.
function heroLogo(model: BusinessProfileViewModel, ed: EditorMarks): string {
  if (!model.logo.src && !model.logo.mediaAssetId) return "";
  const logo = sitePicture(model.mediaBasePath, model.logo, `<img class="site-hero-logo"${siteImageSources(model.mediaBasePath, model.logo)} fetchpriority="high" alt="${escapeHtml(model.logo.alt)}">`);
  if (ed.on) return logo;
  const copy = pageCopy(model);
  return `<button class="site-hero-logo-btn" type="button" data-md-trigger aria-controls="logo-view" aria-haspopup="dialog" aria-label="${escapeHtml(copy("Show the logo larger"))}">${logo}</button>`;
}

/** The enlarged logo window. The surface is one picture (data-md-picture): morph-dialog.js flies the round logo into the
 *  square and fetches the larger file in the background once the page has settled (data-md-src). The small logo, already
 *  on the page, sits under the larger file, so the window shows a picture before the larger file is decoded. It has no
 *  close button (owner, Dec 11): a tap outside the picture or Escape closes it. */
function logoWindow(model: BusinessProfileViewModel, ed: EditorMarks): string {
  if (ed.on || (!model.logo.src && !model.logo.mediaAssetId)) return "";
  const copy = pageCopy(model);
  return [
    `<dialog class="md-dialog is-center" id="logo-view" aria-label="${escapeHtml(model.logo.alt || copy("Logo"))}">`,
    '<div class="md-overlay"></div>',
    '<div class="md-surface logo-view" data-part="surface" data-md-picture>',
    sitePicture(model.mediaBasePath, model.logo, `<img class="logo-view-small"${siteImageSources(model.mediaBasePath, model.logo)} alt="">`, "logo-view-pic"),
    `<img class="logo-view-large" data-md-src="${escapeHtml(siteLargeImageSrc(model.mediaBasePath, model.logo))}" alt="">`,
    "</div>",
    "</dialog>",
  ].join("");
}

// A page with no cover photo gets no cover box: an empty src drew a broken-image mark in the hero, and the tint alone
// drew a darker band across the lower hero (published page of a business without a cover, Dec 11).
function heroCover(model: BusinessProfileViewModel): string {
  if (!model.cover.src && !model.cover.mediaAssetId) return "";
  // Its blurred preview, like every other photo's, shows until the file arrives (owner, 2026-12-19): on a slow line the
  // cover could come after the intro's panels opened and left an empty band.
  const preview = sitePreviewClass(model.cover).trim();
  return `<div class="site-hero-cover">${sitePicture(model.mediaBasePath, model.cover, `<img${preview ? ` class="${preview}"` : ""}${siteImageSources(model.mediaBasePath, model.cover)}${sitePreviewStyle(model.cover)} alt="">`)}<div class="site-hero-tint"></div></div>`;
}

function hero(model: BusinessProfileViewModel, ed: EditorMarks): string {
  return [
    `<section class="site-hero"${sectionAttrs(ed, "profile-hero")}>`,
    heroCover(model),
    heroLogo(model, ed),
    `<h1 class="site-hero-name pop-sb">${heroName(model.businessName)}</h1>`,
    heroRows(model),
    "</section>",
    logoWindow(model, ed),
  ].join("");
}

// Prototype person icon: "ico-plain" bobs until the contact is added, then "ico-done" (person with a tick) shows.
const contactsIcon = '<svg class="contacts-ico" viewBox="0 0 24 24" aria-hidden="true">'
  + '<g class="ico-plain"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></g>'
  + '<g class="ico-done"><circle cx="9" cy="8" r="4"/><path d="M1 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/><path d="M17 12l2.2 2.2L23 10"/></g></svg>';

// A button: shell.js builds the contact card from the business name and location carried in the data attributes
// and downloads it, as the prototype does. No contact details means no band.
function contactsBand(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const copy = pageCopy(model);
  const vcard = model.contact.vcard?.trim();
  const phone = model.contact.phone.trim();
  if (!vcard && !phone) return "";
  const tracking = vcard ? analyticsAttr(model.analyticsActions, "vcard") : "";
  const name = escapeHtml(model.businessName);
  const address = escapeHtml(model.location ?? "");
  return `<div class="contacts-band"${sectionAttrs(ed, "add-contact", true)}><button class="contacts-btn" type="button" data-vcard-name="${name}" data-vcard-phone="${escapeHtml(phone)}" data-vcard-address="${address}" aria-label="${escapeHtml(copy("Add {name} to contacts", { name: model.businessName }))}"${tracking}>${contactsIcon}<span>${copy("Add to contacts")}</span></button></div>`;
}

// Today's update: the message runs on an endless tape (shell.js clones it to fill the bar). The label and age are not shown,
// as in the prototype; they stay in the accessible name so the owner's text is still read out.
function updateBanner(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const update = model.update;
  if (!update?.message) return "";
  const copy = pageCopy(model);
  const label = [update.label, update.age].filter(Boolean).join(", ");
  return [
    `<section class="update" aria-label="${escapeHtml(copy("Today's update"))}"${sectionAttrs(ed, "update", true)}>`,
    '<div class="tape">',
    '<div class="tape__track" dir="ltr">', // the loop moves left in both languages; the message inside keeps its own direction
    // dir="auto": the owner's message keeps its own direction, so an English sentence in the Arabic page keeps its full stop at the end.
    `<ul class="tape__group"><li class="tape__item" dir="auto">${escapeHtml(update.message)}</li></ul>`,
    "</div></div>",
    label ? `<span class="visually-hidden">${escapeHtml(label)}</span>` : "",
    "</section>",
  ].join("");
}

type QuickTile = { action: string; label: string; href: string; icon: "call" | "whatsapp" | "directions" | "google"; aria: string };

function quickTiles(model: BusinessProfileViewModel, ed: EditorMarks): string[] {
  const copy = pageCopy(model);
  const edge = inlineStart(model.language);
  const phone = model.contact.phone.trim();
  const tiles: QuickTile[] = [];
  if (phone) tiles.push({ action: "phone", label: "CALL", href: `tel:${phone}`, icon: "call", aria: "Call" });
  if (model.contact.whatsapp) tiles.push({ action: "whatsapp", label: "WHATSAPP", href: model.contact.whatsapp, icon: "whatsapp", aria: "WhatsApp" });
  tiles.push({ action: "directions", label: "DIRECTIONS", href: model.actions.directions, icon: "directions", aria: "Directions" });
  if (model.actions.reviews) tiles.push({ action: "reviews", label: "REVIEWS", href: model.actions.reviews, icon: "google", aria: "Reviews" });
  // Five tiles fill the row at the prototype's pitch. Fewer tiles spread across the same row (first at the start, last at
  // the end), so a café without Reviews or Wi-Fi doesn't get a row bunched at one side with an empty gap after it.
  const count = tiles.length + (model.wifi ? 1 : 0);
  const pitch = count >= 5 ? quickSlot : count > 1 ? (quickRowWidth - quickTileWidth) / (count - 1) : 0;
  const offset = count === 1 ? (quickRowWidth - quickTileWidth) / 2 : 0;
  const at = (index: number) => `${edge}:${+(offset + index * pitch).toFixed(2)}px;`;
  return tiles.map((tile, index): string => {
    const left = at(index);
    const body = tile.label === "DIRECTIONS"
      ? `<span class="abs" style="${edge}:22px; top:7.5px; width:24px; height:24px; overflow:hidden;"><span class="abs" style="${edge}:4px; top:2px; width:16px; height:20px;"><span class="abs" style="${edge}:-1px; top:-1px; width:18px; height:22px;">${siteGlyph("directions", "qa-directions")}</span></span></span>`
      : siteGlyph(tile.icon, "qa-icon");
    return `<a class="qa" href="${safeHref(tile.href)}" style="${left}" aria-label="${copy(tile.aria)}"${analyticsAttr(model.analyticsActions, tile.action)}>${body}<span class="qa-label">${copy(tile.label)}</span></a>`;
  }).concat(model.wifi ? [wifiTile(model, at(tiles.length), ed)] : []);
}

function wifiTile(model: BusinessProfileViewModel, left: string, ed: EditorMarks): string {
  const copy = pageCopy(model);
  return `<a class="qa" id="wifi-qa" href="#wifi" data-md-trigger aria-controls="wifi-sheet" aria-haspopup="dialog" aria-label="${copy("Wi-Fi")}" style="${left}"${sectionAttrs(ed, "wifi", true)}${analyticsAttr(model.analyticsActions, "wifi")}>${siteGlyph("wifi", "qa-icon")}<span class="qa-label">${copy("WI-FI")}</span></a>`;
}

function quickActions(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const tiles = quickTiles(model, ed);
  if (!tiles.length) return "";
  return `<section class="quick"${sectionAttrs(ed, "contact-actions", true)}><div class="qa-row">${tiles.join("")}</div></section>`;
}

/** The profile top: brand bar, hero, Add to contacts, update banner, and quick actions. */
export function renderSiteTop(model: BusinessProfileViewModel, ed: EditorMarks = publicMarks): string {
  return [
    // the owner's preview (Edit) never shows the switch: a tap there opens editors, not pages
    brandBar(model.brandName, model.language, !ed.on && model.languageSwitchHref ? model.languageSwitchHref : null),
    hero(model, ed),
    contactsBand(model, ed),
    updateBanner(model, ed),
    quickActions(model, ed),
  ].join("\n");
}
