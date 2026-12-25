// Bound profile bands of the site page: services, top picks, reviews, about, gallery, social links, opening hours, locations, FAQs, and payment options.
// Each band copies the prototype markup per item; an empty data list omits the band. FAQ and payment bands stay in the DOM as hidden sections because faq.js looks them up by id.
// Section order and hidden sections come from the view model (sectionOrder, hiddenSections). Editor markers (site-editor-marks.ts) are added only in the owner preview.
// Excludes the hero and quick actions (site-profile-top.ts) and the footer (site-profile-frame.ts).
import { branchHref, escapeHtml, safeHref } from "../profile-view-model";
import type { BusinessProfileViewModel, ProfileImage, ProfileService } from "../profile-view-model";
import { paymentMethod, socialPlatform } from "../../domain/profile-tracking";
import { contactEntries, contactHref, hasContactList, isLinkKind, isPaymentKind, kindName, type ContactEntry } from "../../domain/profile-contacts";
import { contactIconSvg } from "../../domain/profile-contact-icons";
import { analyticsAttr, inlineStart, openStatusParts, paragraphsOf, siteGlyph, siteImageSources, sitePreviewClass, sitePreviewStyle, starCount } from "./site-profile-helpers";
import { addCard, itemAttr, publicMarks, sectionAttrs, type EditorMarks } from "./site-editor-marks";
import { pageCopy } from "./site-copy";
import { groupOpeningHours } from "./opening-hours-groups";
import { openingScheduleData } from "./opening-schedule";
import { serviceCtaLink } from "./site-cta";
import { isWalletKind, walletWindowId, wallets, type Wallet } from "./site-wallet-window";

type Model = BusinessProfileViewModel;

const arrow = siteGlyph("arrow");
// An image with no file draws nothing: an empty src shows a broken-image mark on iOS Safari.
const hasImage = (image: ProfileImage | undefined) => Boolean(image && (image.src || image.mediaAssetId));
const photo = (image: ProfileImage, model: Model) => !hasImage(image) ? "" :
  `<img class="photo"${siteImageSources(model.mediaBasePath, image)} alt="${escapeHtml(image.alt)}" loading="lazy" decoding="async">`;

// The price reads "60.00 EGP" in the owner's data; the back face sets the currency smaller, as the prototype does.
function priceHtml(price: string, copy: (key: string, values?: Record<string, string | number>) => string): string {
  const match = /^(.*\d)\s+(\D+)$/.exec(price.trim());
  if (!match) return escapeHtml(copy("From {price}", { price: price.trim() }));
  const [, amount = "", currency = ""] = match;
  return copy("From {price}", { price: `${escapeHtml(amount)} <span class="cur">${escapeHtml(currency.trim())}</span>` });
}

// The back face follows the prototype: the title and the price share the top row, the bullets sit under it.
// Blank bullets are skipped.
function serviceCard(service: ProfileService, index: number, model: Model, ed: EditorMarks): string {
  const copy = pageCopy(model);
  const points = (service.points ?? []).map((point) => point.trim()).filter(Boolean);
  const title = escapeHtml(service.title);
  // The link is built here, at publish (site-cta.ts): the owner's target, address and message with its placeholders filled.
  const book = serviceCtaLink(model, service);
  const bookHref = book.href ? ` href="${safeHref(book.href)}"` : "";
  const bookTab = book.href && book.newTab ? ' target="_blank" rel="noopener"' : "";
  const bookLabel = service.actionLabel?.trim() ? escapeHtml(service.actionLabel.trim()) : copy("Book now");
  const backTitle = `<p dir="auto" class="os-sb body-lg flip-item" style="--i:0">${title}</p>`;
  const price = service.price ? `<p dir="auto" class="flip-price flip-item" style="--i:${points.length + 1}">${priceHtml(service.price, copy)}</p>` : "";
  const bullets = points.length
    ? `<ul class="flip-list">${points.map((point, index) => `<li class="flip-item" style="--i:${index + 1}">${arrow}<span dir="auto" class="text-1">${escapeHtml(point)}</span></li>`).join("")}</ul>`
    : "";
  const description = service.description ? `<p dir="auto" class="os-rg caption text-2">${escapeHtml(service.description)}</p>` : "";
  return [
    `<div class="flip"${itemAttr(ed, index)}>`,
    `<label class="flip-hit"><input class="flip-toggle" type="checkbox" aria-label="${escapeHtml(copy("Show details: {name}", { name: service.title }))}"></label>`,
    `<a class="flip-cta"${bookHref}${bookTab} style="--i:${points.length + 2}"${analyticsAttr(model.analyticsActions, book.action)}><span>${bookLabel}</span></a>`,
    '<div class="flip-card">',
    '<div class="flip-face flip-front">',
    hasImage(service.image) ? `<img class="flip-img${sitePreviewClass(service.image)}"${siteImageSources(model.mediaBasePath, service.image)}${sitePreviewStyle(service.image)} alt="${escapeHtml(service.image.alt)}"${index < 2 ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">` : "",
    '<div class="tint"></div>',
    `<div class="flip-ptxt"><p dir="auto" class="os-sb body-lg text-1">${title}</p>${description}</div>`,
    "</div>",
    '<div class="flip-face flip-back">',
    `<div class="flip-head">${backTitle}${price}</div>`,
    bullets,
    "</div>",
    "</div>",
    "</div>",
  ].join("");
}

function servicesBand(model: Model, ed: EditorMarks): string {
  const copy = pageCopy(model);
  if (!model.services.length && !ed.on) return "";
  const cards = model.services.map((service, index) => serviceCard(service, index, model, ed)).join("");
  return `<section class="band"${sectionAttrs(ed, "services", true)} style="height:302px; background:var(--secondary);"><h2 class="h2 pop-sb">${copy("Services")}</h2><div class="carousel" data-carousel data-dots="services-dots" aria-label="${copy("Services")}">${cards}${addCard(ed, "")}</div><div class="photo-dots services-dots" id="services-dots" aria-hidden="true"></div></section>`;
}

// Top picks is the catalog's offers carousel (the same 344 x 215 offer cards): catalog.js fills it, and hides the band when no offer is live.
// A page without a catalog has no Top picks band.
function topPicksBand(model: Model, ed: EditorMarks): string {
  if (!model.liveOffers) return "";
  const copy = pageCopy(model);
  return `<section class="band"${sectionAttrs(ed, "top-picks", true)} style="height:314px; background:var(--secondary);"><div style="position:relative; width:100%; height:35px;"><h2 class="h2 pop-sb abs" style="${inlineStart(model.language)}:0; top:0; color:var(--primary);">${copy("Top picks")}</h2></div><div class="carousel scroll-row" id="home-offers" data-carousel data-filled-later data-autoplay data-dots="home-offers-dots" style="width:358px; height:215px;"></div><div class="photo-dots home-dots" id="home-offers-dots" aria-hidden="true"></div></section>`;
}

// Review cards cycle through the prototype's three tones: white, accent, then announcement with the star row in the card colour.
const reviewTones = [
  { background: "var(--white)", color: "var(--primary)", stars: ' style="color:var(--announcement);"', gap: "" },
  { background: "var(--accent)", color: "var(--primary)", stars: ' style="color:var(--announcement);"', gap: "" },
  { background: "var(--announcement)", color: "var(--white)", stars: "", gap: " gap:9px;" },
];

function reviewCard(review: Model["testimonials"][number], index: number, ed: EditorMarks): string {
  const tone = reviewTones[index % reviewTones.length] as (typeof reviewTones)[number];
  const note = review.note ? `<p dir="auto" class="os-rg caption">${escapeHtml(review.note)}</p>` : "";
  return [
    `<article class="review"${itemAttr(ed, index)} style="background:${tone.background}; color:${tone.color};${tone.gap}">`,
    `<p class="ti-sb"${tone.stars}>${"★".repeat(starCount(review.rating))}</p>`,
    `<p dir="auto" class="os-sb body">“${escapeHtml(review.quote)}”</p>`,
    `<p dir="auto" class="os-rg smalltxt">${escapeHtml(review.author)}</p>`,
    note,
    "</article>",
  ].join("");
}

function reviewsBand(model: Model, ed: EditorMarks): string {
  const copy = pageCopy(model);
  if (!model.testimonials.length && !ed.on) return "";
  return `<section class="band"${sectionAttrs(ed, "reviews", true)} style="min-height:252px; padding-bottom:23.7px; background:var(--primary);"${analyticsAttr(model.analyticsActions, "reviews")}><h2 class="h2 pop-md" style="color:var(--white);">${copy("Reviews")}</h2><div class="carousel" data-carousel style="gap:10px;" aria-label="${copy("Reviews")}">${model.testimonials.map((review, index) => reviewCard(review, index, ed)).join("")}${addCard(ed, "")}</div></section>`;
}

function aboutBand(model: Model, ed: EditorMarks): string {
  const paragraphs = paragraphsOf(model.about.body);
  if (!paragraphs.length && !ed.on) return "";
  // Arabic pages default to "عن <name>", English pages to "About <name>".
  const defaultHeading = model.language === "ar" ? `عن ${model.businessName}` : `About ${model.businessName}`;
  const heading = model.about.heading?.trim() || defaultHeading;
  // The paragraphs share one highlighted span with a blank line between them, as the prototype sets it.
  const body = paragraphs.length ? `<p class="about-hl" dir="auto"><span>${paragraphs.map((paragraph) => escapeHtml(paragraph)).join("<br><br>")}</span></p>` : "";
  return `<section class="band"${sectionAttrs(ed, "about", true)} style="min-height:264px; padding-bottom:0; overflow:visible; background:var(--secondary); color:var(--primary);"><h2 dir="auto" class="h2 pop-sb">${escapeHtml(heading)}</h2>${body}</section>`;
}

// A tap on a gallery photo opens the photo window (#gallery-view), which grows out of the photo: the photo across the
// top and its extra photos (at most 14) under it, two to a row. Each card keeps its extras in an inert <template>, so
// none of them downloads with the page; carousel.js loads a card's extras once the photo is in view or touched, so they
// are ready when the window opens. The owner preview keeps plain cards.
function galleryBand(model: Model, ed: EditorMarks): string {
  const copy = pageCopy(model);
  if (!model.gallery.length && !ed.on) return "";
  const cards = model.gallery.map((image, index) => {
    const picture = `<img class="product-photo${sitePreviewClass(image)}"${ed.on ? "" : ' data-part="image"'}${siteImageSources(model.mediaBasePath, image)}${sitePreviewStyle(image)} alt="${escapeHtml(image.alt)}"${ed.on ? "" : ' loading="lazy" decoding="async"'}${!ed.on && index < 2 ? ' fetchpriority="high"' : ""}>`;
    if (ed.on) return `<div class="gallery-card"${itemAttr(ed, index)}>${picture}</div>`;
    const extras = (image.extras ?? []).slice(0, 14).map((extra) => `<img class="gallery-extra${sitePreviewClass(extra)}"${siteImageSources(model.mediaBasePath, extra)}${sitePreviewStyle(extra)} alt="${escapeHtml(extra.alt)}" width="460" height="264" decoding="async">`).join("");
    return `<button class="gallery-card" type="button" data-md-trigger aria-controls="gallery-view" aria-haspopup="dialog">${picture}<template>${extras}</template></button>`;
  }).join("");
  const view = ed.on ? "" : `<dialog class="md-dialog sheet-dialog" id="gallery-view" aria-label="${copy("Gallery")}"><div class="md-overlay"></div><div class="md-surface sheet gallery-view" data-part="surface"><button class="sheet-close" type="button" aria-label="${copy("Close")}" data-md-close data-md-lift><span class="close-mark" aria-hidden="true"></span></button><img class="gallery-main" data-part="image" alt=""><div class="gallery-grid"></div></div></dialog>`;
  return `<section class="band"${sectionAttrs(ed, "gallery", true)} style="height:216px; padding-bottom:24px; background:var(--accent);"><h2 class="h2 pop-sb" style="color:var(--primary);">${copy("Gallery")}</h2><div class="carousel" data-carousel aria-label="${copy("Gallery")}">${cards}${addCard(ed, "")}</div>${view}</section>`;
}

function socialBand(model: Model, ed: EditorMarks): string {
  const copy = pageCopy(model);
  // With the owner's list, a link that already has its own button above is not shown a second time here.
  const stored = hasContactList(model);
  const links = stored ? contactEntries(model).filter((entry) => isLinkKind(entry.kind)) : [];
  const buttons = new Set(links.filter((entry) => entry.buttons).map((entry) => contactHref(entry)));
  const shown = model.socialLinks.map((link, index) => ({ link, index })).filter(({ link }) => !buttons.has(link.href));
  if (!shown.length && !ed.on) return "";
  const many = shown.length > 4;
  const tiles = shown.map(({ link, index }) => {
    const platform = socialPlatform({ href: link.href, icon: link.label });
    const icon = ["instagram", "facebook", "tiktok"].includes(platform) ? platform : undefined;
    const kind = icon ? undefined : links.find((entry) => contactHref(entry) === link.href)?.kind;
    const handle = link.handle?.trim();
    const label = escapeHtml(link.label);
    const name = handle ? `${link.label}: ${handle}` : link.label;
    return [
      `<a class="social"${itemAttr(ed, index)} href="${safeHref(link.href)}" aria-label="${escapeHtml(name)}"${many ? ' style="flex:1 0 calc(25% - 6px)"' : ""}${analyticsAttr(model.analyticsActions, `social:${socialPlatform(link)}`)}>`,
      `<span dir="auto" class="s-label">${label}</span>`,
      handle ? `<span dir="auto" class="s-handle">${escapeHtml(handle)}</span>` : "",
      icon ? `<svg class="s-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><use href="#site-icon-${icon}"/></svg>`
        : kind ? contactIconSvg(kind, "s-icon") : "",
      "</a>",
    ].join("");
  }).join("");
  // More than four links take a second row.
  const size = many ? "min-height:142px" : "height:142px";
  const row = many ? "flex-wrap:wrap; width:358px" : "width:358px; height:58px";
  return `<section class="band"${sectionAttrs(ed, "social-links", true)} style="${size}; padding-bottom:24px; background:var(--primary);"><h2 class="h2 pop-sb" style="color:var(--white);">${copy("Social links")}</h2><div style="display:flex; gap:8px; ${row};">${tiles}${addCard(ed, "is-flex-row")}</div></section>`;
}

function hoursBand(model: Model, ed: EditorMarks): string {
  const copy = pageCopy(model);
  if (!model.openingHours.length && !ed.on) return "";
  // The top line is the open status with "Open" in front ("Open until 5:00 PM", "مفتوح حتى 5:00 PM"); other statuses show as written.
  const raw = openStatusParts(model.openStatus);
  const until = /^until (.+)$/.exec(raw.detail);
  const line = raw.status === "Open now" && until?.[1] ? copy("Open until {time}", { time: until[1] }) : model.openStatus;
  // open-status.js rewrites the marked line from the café's clock when the page has usable hours (opening-schedule.ts).
  const live = openingScheduleData(model) !== null;
  const top = line || live ? `<p dir="auto" class="os-rg smalltxt nowrap"${live ? " data-open-line" : ""}>${escapeHtml(line)}</p>` : "";
  // Owner text keeps its own direction (dir="auto", so "7:00 AM — 6:00 PM" keeps its order); standard weekday names come from the page copy.
  // Consecutive days with the same hours share one row ("Mon – Thu"); owner-written day labels stay as written.
  const rows = groupOpeningHours(model.openingHours, model.language).map((row) => `<div class="hours-row os-sb"><span dir="auto" class="day">${escapeHtml(copy(row.day))}</span><span dir="auto" class="time">${escapeHtml(row.hours)}</span></div>`).join("");
  return `<section class="band"${sectionAttrs(ed, "opening-hours", true)} style="min-height:213px; padding-bottom:0; background:var(--secondary); color:var(--primary);">${top}<h2 class="h2 pop-sb">${copy("Opening hours")}</h2>${rows}</section>`;
}

function locationsBand(model: Model, ed: EditorMarks): string {
  const copy = pageCopy(model);
  if (!model.branches.length && !ed.on) return "";
  const cards = model.branches.map((branch, index) => {
    // A tap opens the branch's map or the owner's other link. The owner preview keeps a plain card so taps edit it.
    const href = ed.on ? "" : branchHref(branch);
    const tag = href ? "a" : "article";
    return [
      `<${tag} class="photo-card"${href ? ` href="${safeHref(href)}"` : ""}${itemAttr(ed, index)} style="width:323px; height:226px;"${analyticsAttr(model.analyticsActions, `branch:${index}`)}>`,
      // A branch with no photo of its own shows the café's cover, so the card is never an empty grey box.
      photo(hasImage(branch.image) ? branch.image! : { ...model.cover, alt: branch.name }, model),
      '<div class="tint"></div>',
      `<div class="ptxt" style="${inlineStart(model.language)}:12px; top:171px;">`,
      `<p dir="auto" class="os-sb body-lg text-1">${escapeHtml(branch.name)}</p>`,
      `<p dir="auto" class="os-rg caption text-2">${escapeHtml(branch.address)}</p>`,
      "</div>",
      `</${tag}>`,
    ].join("");
  }).join("");
  return `<section class="band"${sectionAttrs(ed, "branches", true)} style="height:302px; background:var(--secondary);"><h2 class="h2 pop-sb" style="color:var(--primary);">${copy("Locations")}</h2><div class="carousel" data-carousel aria-label="${copy("Locations")}">${cards}${addCard(ed, "")}</div></section>`;
}

// The hidden placeholder keeps the id that faq.js and the payment layout look up when the owner hides the section.
const hiddenBand = (id: string) => `<section class="band" id="${id}" hidden></section>`;

function faqBand(model: Model, ed: EditorMarks): string {
  const copy = pageCopy(model);
  if (!model.faqs.length && !ed.on) return hiddenBand("faq-band");
  const items = model.faqs.map((faq, index) => {
    const n = index + 1;
    return [
      `<div class="faq-item"${itemAttr(ed, index)}>`,
      `<button class="faq-q" type="button" id="faq-q${n}" aria-expanded="false" aria-controls="faq-a${n}" dir="auto">${escapeHtml(faq.question)}</button>`,
      '<div class="faq-track"><div class="faq-clip"><div class="faq-row">',
      `<div class="faq-a" id="faq-a${n}" role="region" aria-labelledby="faq-q${n}" dir="auto">${escapeHtml(faq.answer)}</div>`,
      '<span class="faq-avatar" aria-hidden="true"></span>',
      "</div></div></div>",
      "</div>",
    ].join("");
  }).join("");
  return `<section class="band" id="faq-band"${sectionAttrs(ed, "faq", true)} style="min-height:288px; background:var(--secondary); color:var(--primary);"><h2 class="h2 pop-sb">${copy("FAQs")}</h2><div class="faq" id="faq">${items}${addCard(ed, "")}</div></section>`;
}

const payIcon = (body: string) => `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const spriteIcon = (name: "vodafone" | "instapay") => payIcon(`<use href="#site-icon-${name}"/>`);

/** A tile that opens its wallet's window (site-wallet-window.ts). */
function walletTile(wallet: Wallet, index: number, model: Model): string {
  const tracking = analyticsAttr(model.analyticsActions, `pay:${wallet.method}`);
  return `<button class="pay" type="button" data-md-trigger aria-controls="${walletWindowId(index)}" aria-haspopup="dialog" aria-label="${escapeHtml(wallet.name)}"${tracking}>${wallet.icon}<span dir="auto">${escapeHtml(wallet.label)}</span></button>`;
}

/** One way to pay from the owner's list that is not a wallet: a link opens; other text is copied by a tap. */
function paymentTile(entry: ContactEntry, model: Model): string {
  const language = model.language === "ar" ? "ar" : "en";
  const method = kindName(entry.kind, language);
  const own = entry.name?.trim() ?? "";
  const name = own ? `${method} · ${own}` : method;
  const tracking = analyticsAttr(model.analyticsActions, `pay:${paymentMethod(kindName(entry.kind, "en"))}`);
  const icon = entry.kind === "vodafone-cash" ? spriteIcon("vodafone") : entry.kind === "instapay" ? spriteIcon("instapay") : contactIconSvg(entry.kind);
  const value = entry.value.trim();
  const inner = `${icon}<span dir="auto">${escapeHtml(own || method)}</span>`;
  if (!isWalletKind(entry.kind) && /^https:\/\//i.test(value)) return `<a class="pay" href="${safeHref(value)}" target="_blank" rel="noopener" aria-label="${escapeHtml(name)}"${tracking}>${inner}</a>`;
  if (!isWalletKind(entry.kind) && value) return `<button class="pay" type="button" data-copy="${escapeHtml(value)}" aria-label="${escapeHtml(`${name}: ${value}`)}"${tracking}>${inner}</button>`;
  return `<div class="pay"${tracking}>${inner}</div>`;
}

// A method from the older `payments` field.
function fieldPaymentTile(image: ProfileImage, model: Model): string {
  const method = paymentMethod(image.alt);
  // The method is read from the name, which may be Arabic (paymentMethod keeps Latin letters only): both spellings get the icon.
  const icon = method === "instapay" || /إنستاباي/.test(image.alt) ? "instapay" : method === "vodafone_cash" || /فودافون/.test(image.alt) ? "vodafone" : undefined;
  return `<div class="pay"${analyticsAttr(model.analyticsActions, `pay:${method}`)}>${icon ? spriteIcon(icon) : ""}<span dir="auto">${escapeHtml(image.alt)}</span></div>`;
}

/** The tiles in order: the owner's list, or the older field, where "Vodafone Cash" opens the window once a number is set. */
function paymentTiles(model: Model): string[] {
  const open = wallets(model);
  if (!hasContactList(model)) {
    return model.payments.map((image) => (open.length && ["vodafone cash", "فودافون كاش"].includes(image.alt.trim().toLowerCase())
      ? walletTile(open[0]!, 0, model) : fieldPaymentTile(image, model)));
  }
  // Methods the list does not know stay as they were written.
  const known = /^\s*(instapay|إنستاباي|vodafone cash|فودافون كاش)\s*$/i;
  return [
    ...contactEntries(model).filter((entry) => isPaymentKind(entry.kind)).map((entry) => {
      const index = open.findIndex((wallet) => wallet.entryId === entry.id);
      return index < 0 ? paymentTile(entry, model) : walletTile(open[index]!, index, model);
    }),
    ...model.payments.filter((image) => !known.test(image.alt)).map((image) => fieldPaymentTile(image, model)),
  ];
}

function paymentBand(model: Model, ed: EditorMarks): string {
  const copy = pageCopy(model);
  const methods = paymentTiles(model);
  if (!methods.length && !ed.on) return hiddenBand("payment-band");
  // More than three ways to pay take more rows.
  const many = methods.length > 3;
  const size = many ? "min-height:115px" : "height:115px";
  const row = many ? "flex-wrap:wrap; width:358px" : "width:358px; height:39px";
  return `<section class="band${many ? " pay-rows" : ""}" id="payment-band"${sectionAttrs(ed, "payment-options", true)} style="${size}; background:var(--primary);"><h2 class="h2 pop-sb" style="color:var(--white);">${copy("Payment options")}</h2><div style="display:flex; gap:8px; ${row};">${methods.join("")}${addCard(ed, "is-flex-row")}</div></section>`;
}

// Band builders by the section ids the owner's sectionOrder and hiddenSections use. Default order is the prototype's.
const bandBuilders: Record<string, (model: Model, ed: EditorMarks) => string> = {
  services: servicesBand,
  "top-picks": topPicksBand,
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

/** Profile bands in the owner's order (the listed sections first, the rest in prototype order). Hidden sections are left out, except in the owner preview, where they stay dimmed. */
export function renderSiteBands(model: Model, marks: EditorMarks = publicMarks): string {
  const hidden = new Set(model.hiddenSections ?? []);
  const listed = (model.sectionOrder ?? []).filter((id) => id in bandBuilders);
  const order = [...new Set([...listed, ...defaultOrder])];
  const ed: EditorMarks = { ...marks, hidden: new Set([...marks.hidden, ...hidden]) };
  return order
    .filter((id) => marks.on || !hidden.has(id))
    .map((id) => bandBuilders[id]!(model, ed))
    .filter(Boolean)
    .join("\n");
}
