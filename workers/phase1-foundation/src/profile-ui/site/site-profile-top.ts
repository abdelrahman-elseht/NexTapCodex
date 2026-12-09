// Bound profile top of the site page: brand bar, hero (logo, name, location, open status, rating), Add to contacts, update banner, quick actions.
// Markup follows the prototype (site-body-profile-raw.ts); all text and links come from BusinessProfileViewModel. Editor markers come from site-editor-marks.ts.
// Excludes the section bands (site-profile-bands.ts) and the footer (site-profile-frame.ts).
import { escapeHtml, safeHref } from "../profile-view-model";
import type { BusinessProfileViewModel } from "../profile-view-model";
import { analyticsAttr, inlineStart, openStatusParts, siteAssetBase, siteImageSrc } from "./site-profile-helpers";
import { publicMarks, sectionAttrs, type EditorMarks } from "./site-editor-marks";
import { siteCopy, type SiteCopyLanguage } from "./site-copy";

const quickSlot = 72;   // the prototype's tile pitch: 68px tiles with 4px gaps

function brandBar(name: string, language: SiteCopyLanguage): string {
  const align = language === "ar" ? "right" : "left";
  return `<header class="site-head"><p class="abs os-sb body-lg site-brand-name" style="${inlineStart(language)}:20px; top:20.5px; width:350px; color:var(--white); text-align:${align};">${escapeHtml(name)}</p></header>`;
}

// Two lines: the first word, then the rest. The second line keeps the prototype's "Coffee" box (left 18.79px, width 352.63px).
function heroName(businessName: string): string {
  const [first = "", ...rest] = businessName.trim().split(/\s+/);
  if (!rest.length) return `<span class="site-hero-line">${escapeHtml(first)}</span>`;
  return `<span class="site-hero-line">${escapeHtml(first)}</span><span class="site-hero-line site-hero-line-2">${escapeHtml(rest.join(" "))}</span>`;
}

function heroRows(model: BusinessProfileViewModel): string {
  const rows: string[] = [];
  if (model.location) {
    rows.push(`<div class="site-hero-row"><img class="site-hero-icon" src="${siteAssetBase}/icon-location.svg" alt=""><p class="os-rg body site-hero-text">${escapeHtml(model.location)}</p></div>`);
  }
  if (model.openStatus) {
    const { status, detail } = openStatusParts(model.openStatus);
    const detailHtml = detail ? ` <span class="os-rg caption">${escapeHtml(detail)}</span>` : "";
    rows.push(`<div class="site-hero-row"><img class="site-hero-icon" src="${siteAssetBase}/icon-time.svg" alt=""><p class="site-hero-text body"><span class="os-sb body">${escapeHtml(status)}</span>${detailHtml}</p></div>`);
  }
  if (model.rating) {
    rows.push(`<div class="site-hero-row site-hero-rating"><img class="site-hero-icon" src="${siteAssetBase}/icon-star.svg" alt=""><p class="os-rg body site-hero-text" style="white-space:pre"> ${escapeHtml(model.rating)}</p></div>`);
  }
  return rows.length ? `<div class="site-hero-meta">${rows.join("")}</div>` : "";
}

function hero(model: BusinessProfileViewModel, ed: EditorMarks): string {
  return [
    `<section class="site-hero"${sectionAttrs(ed, "profile-hero")}>`,
    `<div class="site-hero-cover"><img src="${escapeHtml(siteImageSrc(model.mediaBasePath, model.cover))}" alt=""><div class="site-hero-tint"></div></div>`,
    model.logo.src || model.logo.mediaAssetId ? `<img class="site-hero-logo" src="${escapeHtml(siteImageSrc(model.mediaBasePath, model.logo))}" alt="${escapeHtml(model.logo.alt)}">` : "",
    `<h1 class="site-hero-name pop-sb">${heroName(model.businessName)}</h1>`,
    heroRows(model),
    "</section>",
  ].join("");
}

// The contact file (vcard) as a link, as the older renderer did; without one, the phone number opens the dialer. No contact means no band.
function contactsBand(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const copy = siteCopy(model.language);
  const vcard = model.contact.vcard?.trim();
  const phone = model.contact.phone.trim();
  const href = vcard || (phone ? `tel:${phone}` : "");
  if (!href) return "";
  const tracking = vcard ? analyticsAttr(model.analyticsActions, "vcard") : "";
  return `<div class="contacts-band"${sectionAttrs(ed, "add-contact", true)}><a class="contacts-btn" href="${escapeHtml(safeHref(href))}" aria-label="${escapeHtml(copy("Add {name} to contacts", { name: model.businessName }))}"${tracking}><img src="${siteAssetBase}/icon-contacts.svg" alt=""><span>${copy("Add to contacts")}</span></a></div>`;
}

function updateBanner(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const update = model.update;
  if (!update?.message) return "";
  const edge = inlineStart(model.language);
  return [
    `<section class="update"${sectionAttrs(ed, "update", true)}>`,
    '<div class="update-head">',
    `<p class="abs os-rg caption" style="${edge}:0; top:2px; width:86px; height:14px; color:var(--accent); white-space:nowrap;">${escapeHtml(update.label)}</p>`,
    `<p class="abs os-rg smalltxt" style="${edge}:102px; top:3.5px; width:58px; height:11px; color:var(--white); white-space:nowrap;">${escapeHtml(update.age)}</p>`,
    "</div>",
    `<p class="os-sb body-lg update-message">${escapeHtml(update.message)}</p>`,
    "</section>",
  ].join("");
}

type QuickTile = { action: string; label: string; href: string; icon: string; aria: string };

function quickTiles(model: BusinessProfileViewModel, ed: EditorMarks): string[] {
  const copy = siteCopy(model.language);
  const edge = inlineStart(model.language);
  const phone = model.contact.phone.trim();
  const tiles: QuickTile[] = [];
  if (phone) tiles.push({ action: "phone", label: "CALL", href: `tel:${phone}`, icon: "icon-call.svg", aria: "Call" });
  if (model.contact.whatsapp) tiles.push({ action: "whatsapp", label: "WHATSAPP", href: model.contact.whatsapp, icon: "icon-whatsapp.svg", aria: "WhatsApp" });
  tiles.push({ action: "directions", label: "DIRECTIONS", href: model.actions.directions, icon: "", aria: "Directions" });
  if (model.actions.reviews) tiles.push({ action: "reviews", label: "REVIEWS", href: model.actions.reviews, icon: "icon-google.svg", aria: "Reviews" });
  return tiles.map((tile, index): string => {
    const left = `${edge}:${index * quickSlot}px;`;
    const body = tile.label === "DIRECTIONS"
      ? `<span class="abs" style="${edge}:22px; top:7.5px; width:24px; height:24px; overflow:hidden;"><span class="abs" style="${edge}:4px; top:2px; width:16px; height:20px;"><img class="abs" src="${siteAssetBase}/icon-directions.svg" alt="" style="${edge}:-1px; top:-1px; width:18px; height:22px;"></span></span>`
      : `<img class="qa-icon" src="${siteAssetBase}/${tile.icon}" alt="">`;
    return `<a class="qa" href="${escapeHtml(safeHref(tile.href))}" style="${left}" aria-label="${copy(tile.aria)}"${analyticsAttr(model.analyticsActions, tile.action)}>${body}<span class="qa-label">${copy(tile.label)}</span></a>`;
  }).concat(model.wifi ? [wifiTile(model, tiles.length, ed)] : []);
}

function wifiTile(model: BusinessProfileViewModel, index: number, ed: EditorMarks): string {
  const copy = siteCopy(model.language);
  const edge = inlineStart(model.language);
  return `<a class="qa" id="wifi-qa" href="#wifi" data-md-trigger aria-controls="wifi-sheet" aria-haspopup="dialog" aria-label="${copy("Wi-Fi")}" style="${edge}:${index * quickSlot}px;"${sectionAttrs(ed, "wifi", true)}${analyticsAttr(model.analyticsActions, "wifi")}><img class="qa-icon" src="${siteAssetBase}/icon-wifi.svg" alt=""><span class="qa-label">${copy("WI-FI")}</span></a>`;
}

function quickActions(model: BusinessProfileViewModel, ed: EditorMarks): string {
  const tiles = quickTiles(model, ed);
  if (!tiles.length) return "";
  return `<section class="quick"${sectionAttrs(ed, "contact-actions", true)}><div class="qa-row">${tiles.join("")}</div></section>`;
}

/** The profile top: brand bar, hero, Add to contacts, update banner, and quick actions. */
export function renderSiteTop(model: BusinessProfileViewModel, ed: EditorMarks = publicMarks): string {
  return [
    brandBar(model.brandName, model.language),
    hero(model, ed),
    contactsBand(model, ed),
    updateBanner(model, ed),
    quickActions(model, ed),
  ].join("\n");
}
