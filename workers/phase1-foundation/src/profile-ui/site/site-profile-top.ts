// Bound profile top of the site page (owner, Dec 29: the name first): the place line, the hero (the name in big letters, one quiet line with
// the open status and the stars, the cover with the logo), the news ribbon, then the light block with Add to contacts and the quick buttons.
// All text and links come from BusinessProfileViewModel; the name's size is worked out here, at publish (heading-fit.ts). Editor markers come
// from site-editor-marks.ts. Excludes the section bands (site-profile-bands.ts) and the footer (site-profile-frame.ts).
import { escapeHtml, safeHref } from "../profile-view-model";
import type { BusinessProfileViewModel } from "../profile-view-model";
import { analyticsAttr, hasCart, hasCatalog, menuButton, openStatusText, siteGlyph, siteImageSources, siteLargeImageSrc } from "./site-profile-helpers";
import { sectionAttrs, publicMarks, type EditorMarks } from "./site-editor-marks";
import { pageCopy } from "./site-copy";
import { fitName, headingFace, type HeadingFace } from "./heading-fit";
import { openingScheduleData } from "./opening-schedule";
import { renderLanguageSwitch } from "./site-language-switch";
import { contactAction, contactEntries, contactHref, hasContactList, isPaymentKind, kindName, type ContactEntry } from "../../domain/profile-contacts";
import { contactIconSvg } from "../../domain/profile-contact-icons";
import { hasSomethingToSave, savedContactOf, vcardText } from "./site-saved-contact";

// The place, which opens the directions, and the language switch. The owner preview never shows the switch: a tap there opens editors.
function placeLine(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const toggle = !ed.on && model.languageSwitchHref ? renderLanguageSwitch(model.language, model.languageSwitchHref) : "";
  const place = model.location ? `<a class="site-place" href="${safeHref(model.actions.directions)}">${siteGlyph("location")}<span dir="auto">${escapeHtml(model.location)}</span></a>` : "";
  return `<header class="site-head"${sectionAttrs(ed, "profile-hero")}>${place}${toggle}</header>`;
}

// One quiet line under the name. With usable hours the status carries them (data-hours) and open-status.js writes it from the
// café's clock; the owner's text is only what shows before that script runs. Both spans are always there so the script can
// fill either. A tap goes to the section with more (data-to, home.js), when the page has it.
function heroLine(model: BusinessProfileViewModel): string {
  const copy = pageCopy(model);
  const tag = (section: string, there: boolean, classes: string, attrs: string, inner: string) => (there
    ? `<button type="button" class="${classes} text-link" data-to="${section}"${attrs}>${inner}</button>` : `<p class="${classes}"${attrs}>${inner}</p>`);
  const hidden = new Set(model.hiddenSections ?? []);
  const parts: string[] = [];
  const hours = openingScheduleData(model);
  if (model.openStatus || hours) {
    const { status, detail } = openStatusText(model.openStatus, copy);
    const data = hours ? ` data-hours="${escapeHtml(JSON.stringify(hours))}"` : "";
    const shut = /^closed/i.test(model.openStatus.trim());
    parts.push(tag("opening-hours", model.openingHours.length > 0 && !hidden.has("opening-hours"), `hero-open${shut ? " is-shut" : ""}`, data,
      `<span dir="auto">${escapeHtml(status)}</span>${detail || hours ? ` <span dir="auto"${detail ? "" : " hidden"}>${escapeHtml(detail)}</span>` : ""}`));
  }
  if (model.rating) {
    parts.push(tag("reviews", model.testimonials.length > 0 && !hidden.has("reviews"), "hero-stars site-hero-rating", "",
      `<span dir="auto">${escapeHtml(model.rating)}</span>`));
  }
  return parts.length ? `<div class="hero-line">${parts.join("")}</div>` : "";
}

// A tap on the logo grows it into a window (morph-dialog.js) that shows the logo's larger file. The logo stays a plain
// image in the owner preview, where a tap opens the business details editor instead.
function heroLogo(model: BusinessProfileViewModel, ed: EditorMarks): string {
  if (!model.logo.src && !model.logo.mediaAssetId) return "";
  const logo = `<img class="site-hero-logo${ed.on ? " hero-logo" : ""}"${siteImageSources(model.mediaBasePath, model.logo)} fetchpriority="high" alt="${escapeHtml(model.logo.alt)}">`;
  if (ed.on) return logo;
  const copy = pageCopy(model);
  return `<button class="hero-logo site-hero-logo-btn" type="button" data-md-trigger aria-controls="logo-view" aria-haspopup="dialog" aria-label="${escapeHtml(copy("Show the logo larger"))}">${logo}</button>`;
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

// The cover under the name. Without one, the page's own colours stand in its place; with no logo either, there is nothing to frame.
function heroCover(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const cover = model.cover.src || model.cover.mediaAssetId, logo = heroLogo(model, ed);
  if (!cover && !logo) return "";
  return `<div class="site-hero-cover">${cover ? `<img${siteImageSources(model.mediaBasePath, model.cover)} alt="">` : ""}</div>${logo}`;
}

function hero(model: BusinessProfileViewModel, ed: EditorMarks, face: HeadingFace): string {
  const { size, lines } = fitName(model.businessName, face);
  const plain = !model.cover.src && !model.cover.mediaAssetId;
  return [
    `<section class="site-hero${plain ? " is-plain" : ""}"${sectionAttrs(ed, "profile-hero")}>`,
    `<h1 class="site-hero-name pop-sb" style="font-size:${size}px">${lines.map((line) => `<span dir="auto" class="site-hero-line">${escapeHtml(line)}</span>`).join(" ")}</h1>`,
    heroLine(model),
    heroCover(model, ed),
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
// the prototype does. Nothing to save means no button.
function contactsBand(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const copy = pageCopy(model);
  const vcard = model.contact.vcard?.trim();
  // the way to the menu, one tap from the top, when no Top picks band carries it (site.css hides it beside one)
  const menu = hasCatalog(model) ? menuButton(model) : "";
  if (!hasSomethingToSave(model)) return menu ? `<div class="contacts-band">${menu}</div>` : "";
  const phone = model.contact.phone.trim();
  const card = hasContactList(model) ? savedContactOf(model) : null;
  const tracking = vcard ? analyticsAttr(model.analyticsActions, "vcard") : "";
  const name = escapeHtml(model.businessName);
  // Line breaks as character references, so nothing between here and the phone folds them into spaces.
  const data = card ? `data-vcard="${escapeHtml(vcardText(card)).replace(/\r?\n/g, "&#10;")}"`
    : `data-vcard-phone="${escapeHtml(phone)}" data-vcard-address="${escapeHtml(model.location ?? "")}"`;
  return `<div class="contacts-band"${sectionAttrs(ed, "add-contact", true)}><button class="contacts-btn" type="button" data-vcard-name="${name}" ${data} aria-label="${escapeHtml(copy("Add {name} to contacts", { name: model.businessName }))}"${tracking}>${contactsIcon}<span>${copy("Add to contacts")}</span></button>${menu}</div>`;
}

const newsIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 10v4H7l8 4.5v-13L7 10zM18.5 9a4.5 4.5 0 0 1 0 6M7.5 14.5l1.2 5h2.6l-1-3.8"/></svg>';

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
    `<ul class="tape__group"><li class="tape__item" dir="auto">${newsIcon}<span>${escapeHtml(update.message)}</span></li></ul>`,
    "</div></div>",
    label ? `<span class="visually-hidden">${escapeHtml(label)}</span>` : "",
    "</section>",
  ].join("");
}

/** One quick button. `label` and `aria` are ready to print (escaped). */
type QuickTile = { action: string; label: string; href: string; icon: string; aria: string };

// The built-in words are set as they are said ("WhatsApp"); a word the owner renamed (labels) shows as they wrote it.
const tileLabel = (copy: ReturnType<typeof pageCopy>, words: { label: string; aria: string }) => {
  const label = copy(words.label);
  return label === words.label ? copy(words.aria) : label;
};

const TILE_WORDS: Partial<Record<ContactEntry["kind"], { label: string; aria: string; icon: () => string }>> = {
  mobile: { label: "CALL", aria: "Call", icon: () => siteGlyph("call", "qa-icon") },
  landline: { label: "CALL", aria: "Call", icon: () => siteGlyph("call", "qa-icon") },
  whatsapp: { label: "WHATSAPP", aria: "WhatsApp", icon: () => siteGlyph("whatsapp", "qa-icon") },
  location: { label: "DIRECTIONS", aria: "Directions", icon: () => siteGlyph("directions", "qa-icon qa-directions") },
  "google-reviews": { label: "REVIEWS", aria: "Reviews", icon: () => siteGlyph("google", "qa-icon") },
};

// A page with no list of its own shows the four buttons it always has, from the older fields.
function fieldTiles(model: BusinessProfileViewModel): QuickTile[] {
  const copy = pageCopy(model);
  const tile = (kind: ContactEntry["kind"], action: string, href: string): QuickTile => {
    const words = TILE_WORDS[kind]!;
    return { action, href, label: tileLabel(copy, words), aria: copy(words.aria), icon: words.icon() };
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
    const label = own ? escapeHtml(own) : words ? tileLabel(copy, words) : escapeHtml(plain);
    const aria = own ? escapeHtml(own) : words ? copy(words.aria) : escapeHtml(plain);
    return { action: contactAction(entry), href: contactHref(entry), label, aria, icon: words ? words.icon() : contactIconSvg(entry.kind, "qa-icon") };
  });
}

function quickTiles(model: BusinessProfileViewModel, ed: EditorMarks): string[] {
  const tiles = hasContactList(model) ? entryTiles(model) : fieldTiles(model);
  return tiles.map((tile) => `<a class="qa" href="${safeHref(tile.href)}" aria-label="${tile.aria}"${analyticsAttr(model.analyticsActions, tile.action)}>${tile.icon}<span class="qa-label">${tile.label}</span></a>`)
    .concat(model.wifi ? [wifiTile(model, ed)] : []);
}

function wifiTile(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const copy = pageCopy(model);
  return `<a class="qa" id="wifi-qa" href="#wifi" data-md-trigger aria-controls="wifi-sheet" aria-haspopup="dialog" aria-label="${copy("Wi-Fi")}"${sectionAttrs(ed, "wifi", true)}${analyticsAttr(model.analyticsActions, "wifi")}>${siteGlyph("wifi", "qa-icon")}<span class="qa-label">${tileLabel(copy, { label: "WI-FI", aria: "Wi-Fi" })}</span></a>`;
}

// How many to a row: up to five on one, then even rows of four or five where the count allows, and never a last row of one.
const columns = (count: number) => (count < 6 ? count : count === 6 ? 3 : [4, 5].find((n) => count % n === 0) ?? [4, 5].find((n) => count % n !== 1) ?? 3);

function quickActions(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const tiles = quickTiles(model, ed);
  if (!tiles.length) return "";
  return `<section class="quick"${sectionAttrs(ed, "contact-actions", true)}><div class="qa-row" style="--cols:${columns(tiles.length)}">${tiles.join("")}</div></section>`;
}

/** The small header that comes down once the big name has gone up (home.js): the name and the open line. It rides in the page, so it slides with it. */
export function renderHomeCap(model: BusinessProfileViewModel): string {
  return `<div class="home-top"><div class="home-cap" aria-hidden="true"><p dir="auto" class="pop-sb">${escapeHtml(model.businessName)}</p>${openingScheduleData(model) ? '<p dir="auto" data-open-line></p>' : ""}</div></div>`;
}

/** The profile top: the place, the hero, the news, then Add to contacts and the quick buttons. home.js puts a returning guest's last order first in .home-do. */
export function renderSiteTop(model: BusinessProfileViewModel, ed: EditorMarks = publicMarks, face: HeadingFace = headingFace(model.language)): string {
  const copy = pageCopy(model);
  // the words of a returning guest's card, on a page with a cart
  const again = !ed.on && hasCart(model) ? ` data-last="${escapeHtml(copy("Your last order"))}" data-again="${escapeHtml(copy("Order it again"))}" data-stamp-words="${escapeHtml(copy("{n} of {of} stamps", { n: "{n}", of: "{of}" }))}"` : "";
  return [
    placeLine(model, ed),
    hero(model, ed, face),
    updateBanner(model, ed),
    `<div class="home-do"${again}>${contactsBand(model, ed)}${quickActions(model, ed)}</div>`,
  ].join("\n");
}
