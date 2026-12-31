// Bound profile bands of the site page: services, top picks, reviews, about, gallery, social links, opening hours, locations, FAQs, and payment options.
// Each band is a plain straight section with its title in big letters, sized here at publish (heading-fit.ts), and its own colour (bandTones); an empty
// data list omits the band. FAQ and payment bands stay in the DOM as hidden sections because faq.js looks them up by id.
// Section order and hidden sections come from the view model (sectionOrder, hiddenSections). Editor markers (site-editor-marks.ts) are added only in the owner preview.
// Excludes the hero and quick actions (site-profile-top.ts) and the footer (site-profile-frame.ts).
import { branchHref, escapeHtml, safeHref } from "../profile-view-model";
import type { BusinessProfileViewModel, ProfileImage, ProfileService } from "../profile-view-model";
import { socialPlatform } from "../../domain/profile-tracking";
import { contactEntries, contactHref, hasContactList, isLinkKind } from "../../domain/profile-contacts";
import { contactIconSvg } from "../../domain/profile-contact-icons";
import { analyticsAttr, hasCatalog, menuButton, openStatusParts, paragraphsOf, siteGlyph, siteImageSources, sitePreviewClass, sitePreviewStyle, starCount } from "./site-profile-helpers";
import { addCard, itemAttr, offersAdding, sectionAttrs, publicMarks, type EditorMarks } from "./site-editor-marks";
import { pageCopy } from "./site-copy";
import { fitTitle, headingFace, type HeadingFace } from "./heading-fit";
import { openingHoursRows } from "./opening-hours-groups";
import { openingScheduleData } from "./opening-schedule";
import { serviceCtaLink } from "./site-cta";
import { paymentTiles } from "./site-profile-payments";

type Model = BusinessProfileViewModel;
/** What a band is drawn with, beside its data: the editor's marks and the letters its title is fitted to. */
interface Look { ed: EditorMarks; face: HeadingFace }

const arrow = siteGlyph("arrow");
// An image with no file draws nothing: an empty src shows a broken-image mark on iOS Safari.
const hasImage = (image: ProfileImage | undefined) => Boolean(image && (image.src || image.mediaAssetId));

/** A band. `title` is safe markup, as pageCopy gives it (the owner's words come back escaped). Its colour is filled in by renderSiteBands;
 * `small` titles sit over a short row. */
function band(id: string, look: Look, title: string, inner: string, more: { small?: boolean; room?: number; beside?: string; attrs?: string } = {}): string {
  const { size, wraps } = fitTitle(title.replace(/&#?\w+;/g, "&"), look.face, more.room, more.small ? 44 : undefined);
  const heading = `<h2 dir="auto" class="band-title pop-sb${wraps ? " wraps" : ""}" style="font-size:${size}px"><span>${title}</span></h2>`;
  return `<section class="band ${TONE}"${more.attrs ?? ""}${sectionAttrs(look.ed, id, true)}>${more.beside ? `<div class="band-head">${heading}${more.beside}</div>` : heading}${inner}</section>`;
}
const TONE = "bg-tone";
const dots = (id: string) => `<div class="photo-dots home-dots" id="${id}" aria-hidden="true"></div>`;
const mark = (inner: string) => `<span class="card-mark" aria-hidden="true">${inner}</span>`;
const turn = mark('<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.5-5.8L20 8.5M20 4v4.5h-4.5"/></svg>');   // the card turns over; a plus means add
const pin = mark('<svg viewBox="0 0 24 24"><path d="M12 21s7-6.1 7-11.3a7 7 0 1 0-14 0C5 14.9 12 21 12 21z"/><circle cx="12" cy="9.7" r="2.5"/></svg>');

// The price reads "60.00 EGP" in the owner's data; the back face sets the currency smaller, as the prototype does.
function priceHtml(price: string, copy: (key: string, values?: Record<string, string | number>) => string): string {
  const match = /^(.*\d)\s+(\D+)$/.exec(price.trim());
  if (!match) return escapeHtml(copy("From {price}", { price: price.trim() }));
  const [, amount = "", currency = ""] = match;
  return copy("From {price}", { price: `${escapeHtml(amount)} <span class="cur">${escapeHtml(currency.trim())}</span>` });
}

// The back holds the title, the bullets and the price; blank bullets are skipped. A service with no photo is a coloured card of words.
function serviceCard(service: ProfileService, index: number, model: Model, ed: EditorMarks): string {
  const copy = pageCopy(model);
  const points = (service.points ?? []).map((point) => point.trim()).filter(Boolean);
  const title = escapeHtml(service.title);
  // The link is built here, at publish (site-cta.ts): the owner's target, address and message with its placeholders filled.
  const book = serviceCtaLink(model, service);
  const bookHref = book.href ? ` href="${safeHref(book.href)}"` : "";
  const bookTab = book.href && book.newTab ? ' target="_blank" rel="noopener"' : "";
  const bookLabel = service.actionLabel?.trim() ? escapeHtml(service.actionLabel.trim()) : copy("Book now");
  const price = service.price ? `<p dir="auto" class="flip-price flip-item" style="--i:${points.length + 1}">${priceHtml(service.price, copy)}</p>` : "";
  const bullets = points.length
    ? `<ul class="flip-list">${points.map((point, index) => `<li class="flip-item" style="--i:${index + 1}">${arrow}<span dir="auto" class="text-1">${escapeHtml(point)}</span></li>`).join("")}</ul>`
    : "";
  const description = service.description ? `<p dir="auto" class="text-2">${escapeHtml(service.description)}</p>` : "";
  const image = hasImage(service.image);
  return [
    `<div class="flip"${itemAttr(ed, index)}>`,
    `<label class="flip-hit"><input class="flip-toggle" type="checkbox" aria-label="${escapeHtml(copy("Show details: {name}", { name: service.title }))}"></label>`,
    `<a class="flip-cta"${bookHref}${bookTab} style="--i:${points.length + 2}"${analyticsAttr(model.analyticsActions, book.action)}><span>${bookLabel}</span></a>`,
    '<div class="flip-card">',
    `<div class="flip-face flip-front${image ? "" : " is-plain"}">`,
    image ? `<img class="flip-img${sitePreviewClass(service.image)}"${siteImageSources(model.mediaBasePath, service.image)}${sitePreviewStyle(service.image)} alt="${escapeHtml(service.image.alt)}"${index < 2 ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"><div class="tint"></div>` : "",
    `<div class="ptxt"><p dir="auto" class="pop-sb text-1">${title}</p>${description}</div>`,
    "</div>",
    '<div class="flip-face flip-back">',
    `<p dir="auto" class="pop-sb flip-title flip-item" style="--i:0">${title}</p>`,
    bullets,
    price,
    "</div>",
    `${turn}</div>`,   // on the turning card itself, so no browser ever draws the card over it
    "</div>",
  ].join("");
}

function servicesBand(model: Model, look: Look): string {
  const copy = pageCopy(model), title = copy("Services");
  if (!model.services.length && !offersAdding(look.ed)) return "";
  const cards = model.services.map((service, index) => serviceCard(service, index, model, look.ed)).join("");
  return band("services", look, title, `<div class="carousel" data-carousel data-autoplay="4500" data-dots="services-dots" aria-label="${title}">${cards}${addCard(look.ed, "")}</div>${dots("services-dots")}`);
}

// Top picks is the menu's own offers, on the same cards: catalog.js fills the row. A page without a catalog has no Top picks
// band. With no live offer the band is written hidden, so the page is in its final shape from the first frame: hidden late by
// catalog.js, it moved the Menu button and what stands under the tab bar after the page was shown. data-until is the last
// offer's end, for a page opened after it (site-page-refresh.ts). The owner's preview keeps the band.
function topPicksBand(model: Model, look: Look): string {
  if (!model.liveOffers || !hasCatalog(model)) return "";
  const until = Math.max(0, ...model.liveOffers.offers.map((offer) => Date.parse(offer.endsAtUtc) || 0));
  const hide = look.ed.on ? "" : until > Date.now() ? ` data-until="${until}"` : " hidden";
  return band("top-picks", look, pageCopy(model)("Top picks"), `<div class="carousel" id="home-offers" data-carousel data-filled-later data-autoplay data-dots="home-offers-dots"></div>${dots("home-offers-dots")}`,
    { room: 232, beside: menuButton(model), attrs: ` id="home-picks"${hide}` });
}

// Review cards take three colours in turn (site.css). The circle holds the first letter of the name.
function reviewCard(review: Model["testimonials"][number], index: number, ed: EditorMarks): string {
  const author = review.author.trim();
  return [
    `<article class="review"${itemAttr(ed, index)}>`,
    `<p class="review-stars" role="img" aria-label="${starCount(review.rating)}/5">${"★".repeat(starCount(review.rating))}</p>`,
    `<p dir="auto" class="review-text">“${escapeHtml(review.quote)}”</p>`,
    `<div class="review-who">${author ? `<i class="pop-sb" aria-hidden="true">${escapeHtml([...author][0]!.toUpperCase())}</i>` : ""}<p><b dir="auto">${escapeHtml(author)}</b>${review.note ? `<span dir="auto">${escapeHtml(review.note)}</span>` : ""}</p></div>`,
    "</article>",
  ].join("");
}

function reviewsBand(model: Model, look: Look): string {
  const title = pageCopy(model)("Reviews");
  if (!model.testimonials.length && !offersAdding(look.ed)) return "";
  return band("reviews", look, title, `<div class="carousel" data-carousel data-autoplay="6000" aria-label="${title}">${model.testimonials.map((review, index) => reviewCard(review, index, look.ed)).join("")}${addCard(look.ed, "")}</div>`,
    { attrs: ` id="home-reviews"${analyticsAttr(model.analyticsActions, "reviews")}` });
}

function aboutBand(model: Model, look: Look): string {
  const paragraphs = paragraphsOf(model.about.body);
  if (!paragraphs.length && !offersAdding(look.ed)) return "";
  // Arabic pages default to "عن <name>", English pages to "About <name>".
  const defaultHeading = model.language === "ar" ? `عن ${model.businessName}` : `About ${model.businessName}`;
  // The paragraphs share one highlighted span with a blank line between them, as the prototype sets it.
  const body = paragraphs.length ? `<p class="about-hl" dir="auto"><span>${paragraphs.map((paragraph) => escapeHtml(paragraph)).join("<br><br>")}</span></p>` : "";
  return band("about", look, escapeHtml(model.about.heading?.trim() || defaultHeading), body);
}

// One large photo, then two small ones on top of each other, and so on. A tap opens the photo window (#gallery-view), which
// grows out of the photo: the photo across the top and its extra photos (at most 14) under it, two to a row. Each card keeps
// its extras in an inert <template>, so none of them downloads with the page; carousel.js loads a card's extras once the photo
// is in view or touched, so they are ready when the window opens. The owner preview keeps plain cards.
function galleryBand(model: Model, look: Look): string {
  const { ed } = look, title = pageCopy(model)("Gallery");
  if (!model.gallery.length && !offersAdding(ed)) return "";
  const cards = model.gallery.map((image, index) => {
    const picture = `<img class="product-photo${sitePreviewClass(image)}"${ed.on ? "" : ' data-part="image"'}${siteImageSources(model.mediaBasePath, image)}${sitePreviewStyle(image)} alt="${escapeHtml(image.alt)}"${ed.on ? "" : ' loading="lazy" decoding="async"'}${!ed.on && index < 2 ? ' fetchpriority="high"' : ""}>`;
    const extras = (image.extras ?? []).slice(0, 14);
    const more = extras.length ? `<span class="gallery-more" aria-hidden="true">+${extras.length}</span>` : "";
    if (ed.on) return `<div class="gallery-card"${itemAttr(ed, index)}>${picture}${more}</div>`;
    const files = extras.map((extra) => `<img class="gallery-extra${sitePreviewClass(extra)}"${siteImageSources(model.mediaBasePath, extra)}${sitePreviewStyle(extra)} alt="${escapeHtml(extra.alt)}" width="460" height="264" decoding="async">`).join("");
    return `<button class="gallery-card" type="button" data-md-trigger aria-controls="gallery-view" aria-haspopup="dialog">${picture}${more}<template>${files}</template></button>`;
  });
  const row: string[] = [];
  for (let at = 0; at < cards.length; at += 3) {
    row.push(cards[at]!);
    const pair = cards.slice(at + 1, at + 3);
    // one photo left over stands large rather than alone in half a column
    if (pair.length === 2) row.push(`<div class="gallery-pair">${pair.join("")}</div>`); else row.push(...pair);
  }
  const view = ed.on ? "" : `<dialog class="md-dialog sheet-dialog" id="gallery-view" aria-label="${title}"><div class="md-overlay"></div><div class="md-surface sheet gallery-view" data-part="surface"><button class="sheet-close" type="button" aria-label="${pageCopy(model)("Close")}" data-md-close data-md-lift><span class="close-mark" aria-hidden="true"></span></button><img class="gallery-main" data-part="image" alt=""><div class="gallery-grid"></div></div></dialog>`;
  return band("gallery", look, title, `<div class="carousel gallery-row" data-carousel data-autoplay="4500" aria-label="${title}">${row.join("")}${addCard(ed, "")}</div>${view}`);
}

function socialBand(model: Model, look: Look): string {
  // With the owner's list, a link that already has its own button above is not shown a second time here.
  const stored = hasContactList(model);
  const links = stored ? contactEntries(model).filter((entry) => isLinkKind(entry.kind)) : [];
  const buttons = new Set(links.filter((entry) => entry.buttons).map((entry) => contactHref(entry)));
  const shown = model.socialLinks.map((link, index) => ({ link, index })).filter(({ link }) => !buttons.has(link.href));
  if (!shown.length && !offersAdding(look.ed)) return "";
  const tiles = shown.map(({ link, index }) => {
    const platform = socialPlatform({ href: link.href, icon: link.label });
    const icon = ["instagram", "facebook", "tiktok"].includes(platform) ? platform : undefined;
    const kind = icon ? undefined : links.find((entry) => contactHref(entry) === link.href)?.kind;
    const handle = link.handle?.trim();
    return [
      `<a class="social"${itemAttr(look.ed, index)} href="${safeHref(link.href)}" aria-label="${escapeHtml(handle ? `${link.label}: ${handle}` : link.label)}"${analyticsAttr(model.analyticsActions, `social:${socialPlatform(link)}`)}>`,
      icon ? `<svg class="s-icon" viewBox="0 0 16 16" aria-hidden="true"><use href="#site-icon-${icon}"/></svg>` : kind ? contactIconSvg(kind, "s-icon") : "",
      `<span dir="auto" class="s-label">${escapeHtml(link.label)}</span>`,
      handle ? `<span dir="auto" class="s-handle">${escapeHtml(handle)}</span>` : "",
      "</a>",
    ].join("");
  }).join("");
  return band("social-links", look, pageCopy(model)("Social links"), `<div class="social-row">${tiles}${addCard(look.ed, "is-flex-row")}</div>`, { small: true });
}

function hoursBand(model: Model, look: Look): string {
  const copy = pageCopy(model);
  if (!model.openingHours.length && !offersAdding(look.ed)) return "";
  // The top line is the open status with "Open" in front ("Open until 5:00 PM", "مفتوح حتى 5:00 PM"); other statuses show as written.
  const raw = openStatusParts(model.openStatus);
  const until = /^until (.+)$/.exec(raw.detail);
  const line = raw.status === "Open now" && until?.[1] ? copy("Open until {time}", { time: until[1] }) : model.openStatus;
  // open-status.js rewrites the marked line from the café's clock when the page has usable hours (opening-schedule.ts), and
  // circles the row of the café's own day: each row says which weekdays it covers (data-days).
  const live = openingScheduleData(model) !== null;
  const top = line || live ? `<p dir="auto" class="hours-line"${live ? " data-open-line" : ""}>${escapeHtml(line)}</p>` : "";
  // Owner text keeps its own direction (dir="auto", so "7:00 AM — 6:00 PM" keeps its order); standard weekday names come from the page copy.
  // Consecutive days with the same hours share one row ("Mon – Thu"); owner-written day labels stay as written.
  const rows = openingHoursRows(model.openingHours, model.language).map(({ row, days }) => `<div class="hours-row"${live && days.length ? ` data-days="${days.join("")}"` : ""}><span dir="auto" class="day">${escapeHtml(copy(row.day))}</span><span dir="auto" class="time">${escapeHtml(row.hours)}</span></div>`).join("");
  return band("opening-hours", look, copy("Opening hours"), top + rows, { attrs: ' id="home-opening-hours"' });
}

function locationsBand(model: Model, look: Look): string {
  const { ed } = look, title = pageCopy(model)("Locations");
  if (!model.branches.length && !offersAdding(ed)) return "";
  const cards = model.branches.map((branch, index) => {
    // A tap opens the branch's map or the owner's other link. The owner preview keeps a plain card so taps edit it.
    const href = ed.on ? "" : branchHref(branch);
    const tag = href ? "a" : "article";
    // A branch with no photo of its own shows the café's cover, so the card is never an empty grey box.
    const image = hasImage(branch.image) ? branch.image! : { ...model.cover, alt: branch.name };
    return [
      `<${tag} class="photo-card"${href ? ` href="${safeHref(href)}"` : ""}${itemAttr(ed, index)}${analyticsAttr(model.analyticsActions, `branch:${index}`)}>`,
      `<div class="photo-in">${hasImage(image) ? `<img${siteImageSources(model.mediaBasePath, image)} alt="${escapeHtml(image.alt)}" loading="lazy" decoding="async">` : ""}<div class="tint"></div></div>`,
      `<div class="ptxt"><p dir="auto" class="pop-sb text-1">${escapeHtml(branch.name)}</p>${branch.address ? `<p dir="auto" class="text-2">${escapeHtml(branch.address)}</p>` : ""}</div>`,
      `${href ? pin : ""}</${tag}>`,
    ].join("");
  }).join("");
  return band("branches", look, title, `<div class="carousel" data-carousel data-autoplay="4500" aria-label="${title}">${cards}${addCard(ed, "")}</div>`);
}

// The hidden placeholder keeps the id that faq.js and the payment layout look up when the owner hides the section.
const hiddenBand = (id: string) => `<section class="band" id="${id}" hidden></section>`;

function faqBand(model: Model, look: Look): string {
  if (!model.faqs.length && !offersAdding(look.ed)) return hiddenBand("faq-band");
  const items = model.faqs.map((faq, index) => {
    const n = index + 1;
    return [
      `<div class="faq-item"${itemAttr(look.ed, index)}>`,
      `<button class="faq-q" type="button" id="faq-q${n}" aria-expanded="false" aria-controls="faq-a${n}" dir="auto">${escapeHtml(faq.question)}</button>`,
      '<div class="faq-track"><div class="faq-clip"><div class="faq-row">',
      `<div class="faq-a" id="faq-a${n}" role="region" aria-labelledby="faq-q${n}" dir="auto">${escapeHtml(faq.answer)}</div>`,
      '<span class="faq-avatar" aria-hidden="true"></span>',
      "</div></div></div>",
      "</div>",
    ].join("");
  }).join("");
  return band("faq", look, pageCopy(model)("FAQs"), `<div class="faq" id="faq">${items}${addCard(look.ed, "")}</div>`, { attrs: ' id="faq-band"' });
}

function paymentBand(model: Model, look: Look): string {
  const methods = paymentTiles(model);
  if (!methods.length && !offersAdding(look.ed)) return hiddenBand("payment-band");
  return band("payment-options", look, pageCopy(model)("Payment options"), `<div class="pay-row">${methods.join("")}${addCard(look.ed, "is-flex-row")}</div>`, { small: true, attrs: ' id="payment-band"' });
}

// Band builders by the section ids the owner's sectionOrder and hiddenSections use. Top picks come first (owner, Dec 29); the rest is the prototype's order.
const bandBuilders: Record<string, (model: Model, look: Look) => string> = {
  "top-picks": topPicksBand,
  services: servicesBand,
  reviews: reviewsBand,
  about: aboutBand,
  gallery: galleryBand,
  "social-links": socialBand,
  "opening-hours": hoursBand,
  branches: locationsBand,
  faq: faqBand,
  "payment-options": paymentBand,
};
const defaultOrder = Object.keys(bandBuilders);

// The light colours take turns by place, whatever the owner's order: three of them, so two neighbours still differ when one band
// goes (catalog.js hides Top picks with no live offer). The block above starts cream, so white comes first. Reviews and social
// links keep their own dark ones and take no turn.
const bandTones = ["bg-paper", "bg-gold", "bg-page"] as const;
const ownTones: Record<string, string> = { reviews: "bg-news", "social-links": "bg-main" };

/** Profile bands in the owner's order (the listed sections first, the rest in the default order). Hidden sections are left out, except in the owner preview, where they stay dimmed. */
export function renderSiteBands(model: Model, marks: EditorMarks = publicMarks, face: HeadingFace = headingFace(model.language)): string {
  const hidden = new Set(model.hiddenSections ?? []);
  const listed = (model.sectionOrder ?? []).filter((id) => id in bandBuilders);
  const order = [...new Set([...listed, ...defaultOrder])];
  const look: Look = { ed: { ...marks, hidden: new Set([...marks.hidden, ...hidden]) }, face };
  let turn = 0;
  return order
    .filter((id) => marks.on || !hidden.has(id))
    .map((id) => {
      const html = bandBuilders[id]!(model, look);
      return html.includes(TONE) ? html.replace(TONE, () => ownTones[id] ?? bandTones[turn++ % bandTones.length]!) : html;
    })
    .filter(Boolean)
    .join("\n");
}
