// Bound profile top of the site page: brand bar, hero (logo, name, location, open status, rating), Add to contacts, update banner, quick actions.
// Markup follows the prototype (site-body-profile-raw.ts); all text and links come from BusinessProfileViewModel. Editor markers come from site-editor-marks.ts.
// Excludes the section bands (site-profile-bands.ts) and the footer (site-profile-frame.ts).
import { escapeHtml, safeHref } from "../profile-view-model";
import type { BusinessProfileViewModel } from "../profile-view-model";
import { analyticsAttr, inlineStart, openStatusText, siteGlyph, siteImageSources, siteLargeImageSrc } from "./site-profile-helpers";
import { publicMarks, sectionAttrs, type EditorMarks } from "./site-editor-marks";
import { pageCopy, type SiteCopyLanguage } from "./site-copy";
import { openingScheduleData } from "./opening-schedule";
import { LANGUAGE_SWITCH_ROOM, renderLanguageSwitch } from "./site-language-switch";
import { contactAction, contactEntries, contactHref, hasContactList, isPaymentKind, kindName, type ContactEntry } from "../../domain/profile-contacts";
import { contactIconSvg } from "../../domain/profile-contact-icons";
import { savedContactOf, vcardText } from "./site-saved-contact";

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
  const logo = `<img class="site-hero-logo"${siteImageSources(model.mediaBasePath, model.logo)} fetchpriority="high" alt="${escapeHtml(model.logo.alt)}">`;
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
    `<img class="logo-view-small"${siteImageSources(model.mediaBasePath, model.logo)} alt="">`,
    `<img class="logo-view-large" data-md-src="${escapeHtml(siteLargeImageSrc(model.mediaBasePath, model.logo))}" alt="">`,
    "</div>",
    "</dialog>",
  ].join("");
}

// A page with no cover photo gets no cover box: an empty src drew a broken-image mark in the hero, and the tint alone
// drew a darker band across the lower hero (published page of a business without a cover, Dec 11).
function heroCover(model: BusinessProfileViewModel): string {
  if (!model.cover.src && !model.cover.mediaAssetId) return "";
  return `<div class="site-hero-cover"><img${siteImageSources(model.mediaBasePath, model.cover)} alt=""><div class="site-hero-tint"></div></div>`;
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

// A button: shell.js downloads the contact card. With the owner's list of numbers and links the whole card is written here
// (site-saved-contact.ts) and carried in data-vcard; without one, shell.js builds it from the name, phone and location, as
// the prototype does. Nothing to save means no band.
function contactsBand(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const copy = pageCopy(model);
  const vcard = model.contact.vcard?.trim();
  const phone = model.contact.phone.trim();
  const card = hasContactList(model) ? savedContactOf(model) : null;
  if (card ? !(card.phones.length || card.emails.length || card.links.length || card.notes.length) : !vcard && !phone) return "";
  const tracking = vcard ? analyticsAttr(model.analyticsActions, "vcard") : "";
  const name = escapeHtml(model.businessName);
  // Line breaks as character references, so nothing between here and the phone folds them into spaces.
  const data = card ? `data-vcard="${escapeHtml(vcardText(card)).replace(/\r?\n/g, "&#10;")}"`
    : `data-vcard-phone="${escapeHtml(phone)}" data-vcard-address="${escapeHtml(model.location ?? "")}"`;
  return `<div class="contacts-band"${sectionAttrs(ed, "add-contact", true)}><button class="contacts-btn" type="button" data-vcard-name="${name}" ${data} aria-label="${escapeHtml(copy("Add {name} to contacts", { name: model.businessName }))}"${tracking}>${contactsIcon}<span>${copy("Add to contacts")}</span></button></div>`;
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
    // The loop moves left in both languages (.tape is left to right). The track takes the page's direction, so with reduced
    // motion the still message sits at the page's start.
    `<div class="tape__track" dir="${model.language === "ar" ? "rtl" : "ltr"}">`,
    // dir="auto": the owner's message keeps its own direction, so an English sentence in the Arabic page keeps its full stop at the end.
    `<ul class="tape__group"><li class="tape__item" dir="auto">${escapeHtml(update.message)}</li></ul>`,
    "</div></div>",
    label ? `<span class="visually-hidden">${escapeHtml(label)}</span>` : "",
    "</section>",
  ].join("");
}

/** One quick button. `label` and `aria` are ready to print (escaped). */
type QuickTile = { action: string; label: string; href: string; icon: string; aria: string };

// The directions mark sits in the prototype's own box; every other icon is one 24px square.
const directionsIcon = () => `<span class="abs" style="left:calc(50% - 12px); top:7.5px; width:24px; height:24px; overflow:hidden;"><span class="abs" style="left:4px; top:2px; width:16px; height:20px;"><span class="abs" style="left:-1px; top:-1px; width:18px; height:22px;">${siteGlyph("directions", "qa-directions")}</span></span></span>`;

const TILE_WORDS: Partial<Record<ContactEntry["kind"], { label: string; aria: string; icon: () => string }>> = {
  mobile: { label: "CALL", aria: "Call", icon: () => siteGlyph("call", "qa-icon") },
  landline: { label: "CALL", aria: "Call", icon: () => siteGlyph("call", "qa-icon") },
  whatsapp: { label: "WHATSAPP", aria: "WhatsApp", icon: () => siteGlyph("whatsapp", "qa-icon") },
  location: { label: "DIRECTIONS", aria: "Directions", icon: directionsIcon },
  "google-reviews": { label: "REVIEWS", aria: "Reviews", icon: () => siteGlyph("google", "qa-icon") },
};

// A page with no list of its own shows the four buttons it always has, from the older fields.
function fieldTiles(model: BusinessProfileViewModel): QuickTile[] {
  const copy = pageCopy(model);
  const tile = (kind: ContactEntry["kind"], action: string, href: string): QuickTile => {
    const words = TILE_WORDS[kind]!;
    return { action, href, label: copy(words.label), aria: copy(words.aria), icon: words.icon() };
  };
  const phone = model.contact.phone.trim();
  return [
    ...(phone ? [tile("mobile", "phone", `tel:${phone}`)] : []),
    ...(model.contact.whatsapp ? [tile("whatsapp", "whatsapp", model.contact.whatsapp)] : []),
    tile("location", "directions", model.actions.directions),
    ...(model.actions.reviews ? [tile("google-reviews", "reviews", model.actions.reviews)] : []),
  ];
}

/** The entries shown as buttons, in the owner's order. Money is never a button: it shows under Payment options. */
export const buttonEntries = (model: BusinessProfileViewModel): ContactEntry[] => contactEntries(model)
  .filter((entry) => entry.buttons && !isPaymentKind(entry.kind) && Boolean(entry.value.trim() || entry.kind === "location"));

function entryTiles(model: BusinessProfileViewModel): QuickTile[] {
  const copy = pageCopy(model);
  const language = model.language === "ar" ? "ar" : "en";
  return buttonEntries(model).map((entry): QuickTile => {
    const words = TILE_WORDS[entry.kind];
    const own = entry.name?.trim() ?? "";
    const plain = kindName(entry.kind, language);
    const label = own ? escapeHtml(own.toUpperCase()) : words ? copy(words.label) : escapeHtml(plain.toUpperCase());
    const aria = own ? escapeHtml(own) : words ? copy(words.aria) : escapeHtml(plain);
    return { action: contactAction(entry), href: contactHref(entry), label, aria, icon: words ? words.icon() : contactIconSvg(entry.kind, "qa-icon") };
  });
}

// Up to five to a row; every row fills the width (site.css .qa-flow).
function quickTiles(model: BusinessProfileViewModel, ed: EditorMarks): string[] {
  const tiles = hasContactList(model) ? entryTiles(model) : fieldTiles(model);
  return tiles.map((tile) => `<a class="qa" href="${safeHref(tile.href)}" aria-label="${tile.aria}"${analyticsAttr(model.analyticsActions, tile.action)}>${tile.icon}<span class="qa-label">${tile.label}</span></a>`)
    .concat(model.wifi ? [wifiTile(model, ed)] : []);
}

function wifiTile(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const copy = pageCopy(model);
  return `<a class="qa" id="wifi-qa" href="#wifi" data-md-trigger aria-controls="wifi-sheet" aria-haspopup="dialog" aria-label="${copy("Wi-Fi")}"${sectionAttrs(ed, "wifi", true)}${analyticsAttr(model.analyticsActions, "wifi")}>${siteGlyph("wifi", "qa-icon")}<span class="qa-label">${copy("WI-FI")}</span></a>`;
}

function quickActions(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const tiles = quickTiles(model, ed);
  if (!tiles.length) return "";
  return `<section class="quick quick-flow"${sectionAttrs(ed, "contact-actions", true)}><div class="qa-row qa-flow">${tiles.join("")}</div></section>`;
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
