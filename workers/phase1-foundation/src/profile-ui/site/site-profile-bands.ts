// Bound profile bands of the site page: services, top picks, reviews, about, gallery, social links, opening hours, locations, FAQs, and payment options.
// Each band copies the prototype markup per item; an empty data list omits the band. FAQ and payment bands stay in the DOM as hidden sections because faq.js looks them up by id.
// Section order and hidden sections come from the view model (sectionOrder, hiddenSections). Editor markers (site-editor-marks.ts) are added only in the owner preview.
// Excludes the hero and quick actions (site-profile-top.ts) and the footer (site-profile-frame.ts).
import { escapeHtml, safeHref } from "../profile-view-model";
import type { BusinessProfileViewModel, ProfileImage, ProfileProduct, ProfileService } from "../profile-view-model";
import { paymentMethod, socialPlatform } from "../../domain/profile-tracking";
import { analyticsAttr, inlineStart, openStatusParts, paragraphsOf, siteAssetBase, siteGlyph, siteImageSources, splitLineBreak, starCount } from "./site-profile-helpers";
import { addCard, itemAttr, publicMarks, sectionAttrs, type EditorMarks } from "./site-editor-marks";
import { siteCopy } from "./site-copy";

type Model = BusinessProfileViewModel;

const arrow = siteGlyph("arrow");
const photo = (image: ProfileImage, model: Model) =>
  `<img class="photo"${siteImageSources(model.mediaBasePath, image)} alt="${escapeHtml(image.alt)}">`;

function serviceCard(service: ProfileService, index: number, bookingAction: string, model: Model, ed: EditorMarks): string {
  const copy = siteCopy(model.language);
  // Blank bullets are skipped; the card back title is the service's detail line and is left out when empty.
  const points = (service.points ?? []).map((point) => point.trim()).filter(Boolean);
  const title = escapeHtml(service.title);
  const backTitle = service.detail?.trim() ? `<p class="os-sb body-lg flip-item text-1" style="--i:0">${escapeHtml(service.detail.trim())}</p>` : "";
  // The Book now message names the service and price; the Arabic page writes the price word in Arabic.
  const bookLabel = service.price ? (model.language === "ar" ? `${service.title}، ${copy("From {price}", { price: service.price })}` : `${service.title}, from ${service.price}`) : service.title;
  const bullets = points.length
    ? `<ul class="flip-list">${points.map((point, index) => `<li class="flip-item" style="--i:${index + 1}">${arrow}<span class="text-1">${escapeHtml(point)}</span></li>`).join("")}</ul>`
    : "";
  const price = service.price ? `<p class="flip-price flip-item" style="--i:${points.length + 1}">${escapeHtml(copy("From {price}", { price: service.price }))}</p>` : "";
  const description = service.description ? `<p class="os-rg caption text-2">${escapeHtml(service.description)}</p>` : "";
  return [
    `<div class="flip"${itemAttr(ed, index)}>`,
    `<label class="flip-hit"><input class="flip-toggle" type="checkbox" aria-label="${escapeHtml(copy("Show details: {name}", { name: service.title }))}"></label>`,
    `<a class="flip-cta" href="#" data-book="${escapeHtml(bookLabel)}" target="_blank" rel="noopener" style="--i:${points.length + 2}"${analyticsAttr(model.analyticsActions, bookingAction)}><span>${copy("Book now")}</span>${arrow}</a>`,
    '<div class="flip-card">',
    '<div class="flip-face flip-front">',
    `<img class="flip-img"${siteImageSources(model.mediaBasePath, service.image)} alt="${escapeHtml(service.image.alt)}">`,
    '<div class="tint"></div>',
    `<div class="flip-ptxt"><p class="os-sb body-lg text-1">${title}</p>${description}</div>`,
    "</div>",
    '<div class="flip-face flip-back">',
    backTitle,
    bullets,
    price,
    "</div>",
    "</div>",
    "</div>",
  ].join("");
}

function servicesBand(model: Model, ed: EditorMarks): string {
  const copy = siteCopy(model.language);
  if (!model.services.length && !ed.on) return "";
  // "Book now" goes to WhatsApp when the business has a number there, otherwise the phone (the older renderer's rule).
  const bookingAction = model.contact.whatsapp ? "whatsapp" : "phone";
  const cards = model.services.map((service, index) => serviceCard(service, index, bookingAction, model, ed)).join("");
  return `<section class="band"${sectionAttrs(ed, "services", true)} style="height:302px; background:var(--secondary);"><h2 class="h2 pop-sb">${copy("Services")}</h2><div class="carousel" data-carousel data-dots="services-dots" aria-label="${copy("Services")}">${cards}${addCard(ed, "")}</div><div class="photo-dots services-dots" id="services-dots" aria-hidden="true"></div></section>`;
}

function pickCard(pick: ProfileProduct, index: number, model: Model, ed: EditorMarks): string {
  const { head, tail } = splitLineBreak(pick.name);
  const description = pick.description ? `<p class="os-rg caption text-2" style="width:100%;">${escapeHtml(pick.description)}</p>` : "";
  return [
    `<article class="photo-card"${itemAttr(ed, index)} style="width:251px; height:212px;">`,
    photo(pick.image, model),
    '<div class="tint"></div>',
    `<div class="ptxt" style="${inlineStart(model.language)}:12px; top:137px; width:227px;">`,
    '<div class="pick-head">',
    '<div class="pick-row">',
    `<span class="os-sb body-lg text-1">${escapeHtml(head)}</span>`,
    `<span class="os-rg body" style="color:var(--white); white-space:nowrap;">${escapeHtml(pick.price)}</span>`,
    "</div>",
    `<p class="os-sb body-lg text-1">${escapeHtml(tail)}</p>`,
    "</div>",
    description,
    "</div>",
    "</article>",
  ].join("");
}

function topPicksBand(model: Model, ed: EditorMarks): string {
  const copy = siteCopy(model.language);
  if (!model.liveOffers && !model.topPicks.length && !ed.on) return "";
  // With a published catalog, Top picks is the offers carousel: catalog.js fills it, and carousel.js hides the band when no offer is live.
  if (model.liveOffers) return `<section class="band"${sectionAttrs(ed, "top-picks", true)} style="height:325px; background:var(--secondary);"><div style="position:relative; width:100%; height:34px;"><h2 class="h2 pop-sb abs" style="${inlineStart(model.language)}:0; top:-1px; color:var(--primary);">${copy("Top picks")}</h2></div><div class="carousel scroll-row" id="home-offers" data-carousel data-autoplay data-dots="home-offers-dots" style="width:358px; height:226px;"></div><div class="photo-dots home-dots" id="home-offers-dots" aria-hidden="true"></div></section>`;
  return [
    `<section class="band"${sectionAttrs(ed, "top-picks", true)} style="height:286px; background:var(--secondary);">`,
    `<div style="position:relative; width:100%; height:34px;"><h2 class="h2 pop-sb abs" style="${inlineStart(model.language)}:0; top:-1px; color:var(--primary);">${copy("Top picks")}</h2></div>`,
    `<div class="carousel" aria-label="${copy("Top picks")}">${model.topPicks.map((pick, index) => pickCard(pick, index, model, ed)).join("")}${addCard(ed, "")}</div>`,
    "</section>",
  ].join("");
}

// Review cards cycle through the prototype's three tones: white, accent, then announcement with the star row in the card colour.
const reviewTones = [
  { background: "var(--white)", color: "var(--primary)", stars: ' style="color:var(--announcement);"', gap: "" },
  { background: "var(--accent)", color: "var(--primary)", stars: ' style="color:var(--announcement);"', gap: "" },
  { background: "var(--announcement)", color: "var(--white)", stars: "", gap: " gap:9px;" },
];

function reviewCard(review: Model["testimonials"][number], index: number, ed: EditorMarks): string {
  const tone = reviewTones[index % reviewTones.length] as (typeof reviewTones)[number];
  const note = review.note ? `<p class="os-rg caption">${escapeHtml(review.note)}</p>` : "";
  return [
    `<article class="review"${itemAttr(ed, index)} style="background:${tone.background}; color:${tone.color};${tone.gap}">`,
    `<p class="ti-sb"${tone.stars}>${"★".repeat(starCount(review.rating))}</p>`,
    `<p class="os-sb body">“${escapeHtml(review.quote)}”</p>`,
    `<p class="os-rg smalltxt">${escapeHtml(review.author)}</p>`,
    note,
    "</article>",
  ].join("");
}

function reviewsBand(model: Model, ed: EditorMarks): string {
  const copy = siteCopy(model.language);
  if (!model.testimonials.length && !ed.on) return "";
  return `<section class="band"${sectionAttrs(ed, "reviews", true)} style="min-height:252px; padding-bottom:23.7px; background:var(--primary);"${analyticsAttr(model.analyticsActions, "reviews")}><h2 class="h2 pop-md" style="color:var(--white);">${copy("Reviews")}</h2><div class="carousel" data-carousel style="gap:10px;" aria-label="${copy("Reviews")}">${model.testimonials.map((review, index) => reviewCard(review, index, ed)).join("")}${addCard(ed, "")}</div></section>`;
}

function aboutBand(model: Model, ed: EditorMarks): string {
  const paragraphs = paragraphsOf(model.about.body);
  if (!paragraphs.length && !ed.on) return "";
  // Arabic pages default to "عن <name>", English pages to "About <name>".
  const defaultHeading = model.language === "ar" ? `عن ${model.businessName}` : `About ${model.businessName}`;
  const heading = model.about.heading?.trim() || defaultHeading;
  const body = paragraphs.map((paragraph) => `<p class="about-hl"><span>${escapeHtml(paragraph)}</span></p>`).join("");
  return `<section class="band"${sectionAttrs(ed, "about", true)} style="min-height:160px; padding-bottom:0; background:var(--secondary); color:var(--primary);"><h2 class="h2 pop-sb">${escapeHtml(heading)}</h2>${body}</section>`;
}

function galleryBand(model: Model, ed: EditorMarks): string {
  const copy = siteCopy(model.language);
  if (!model.gallery.length && !ed.on) return "";
  const cards = model.gallery.map((image, index) => `<div class="gallery-card"${itemAttr(ed, index)}><img${siteImageSources(model.mediaBasePath, image)} alt="${escapeHtml(image.alt)}"></div>`).join("");
  return `<section class="band"${sectionAttrs(ed, "gallery", true)} style="height:216px; padding-bottom:24px; background:var(--accent);"><h2 class="h2 pop-sb" style="color:var(--primary);">${copy("Gallery")}</h2><div class="carousel" data-carousel aria-label="${copy("Gallery")}">${cards}${addCard(ed, "")}</div></section>`;
}

function socialBand(model: Model, ed: EditorMarks): string {
  const copy = siteCopy(model.language);
  if (!model.socialLinks.length && !ed.on) return "";
  const tiles = model.socialLinks.map((link, index) => {
    const platform = socialPlatform({ href: link.href, icon: link.label });
    const icon = ["instagram", "facebook", "tiktok"].includes(platform) ? `${siteAssetBase}/icon-${platform}.svg` : undefined;
    const handle = link.handle?.trim();
    const label = escapeHtml(link.label);
    const name = handle ? `${link.label}: ${handle}` : link.label;
    return [
      `<a class="social"${itemAttr(ed, index)} href="${escapeHtml(safeHref(link.href))}" aria-label="${escapeHtml(name)}"${analyticsAttr(model.analyticsActions, `social:${socialPlatform(link)}`)}>`,
      `<span class="s-label">${label}</span>`,
      handle ? `<span class="s-handle">${escapeHtml(handle)}</span>` : "",
      icon ? `<img class="s-icon" src="${icon}" alt="">` : "",
      "</a>",
    ].join("");
  }).join("");
  return `<section class="band"${sectionAttrs(ed, "social-links", true)} style="height:142px; padding-bottom:24px; background:var(--primary);"><h2 class="h2 pop-sb" style="color:var(--white);">${copy("Social links")}</h2><div style="display:flex; gap:8px; width:358px; height:58px;">${tiles}${addCard(ed, "is-flex-row")}</div></section>`;
}

function hoursBand(model: Model, ed: EditorMarks): string {
  const copy = siteCopy(model.language);
  if (!model.openingHours.length && !ed.on) return "";
  // The top line is the open status with "Open" in front ("Open until 5:00 PM"); other statuses show as written.
  const { status, detail } = openStatusParts(model.openStatus);
  const line = status === "Open now" && detail ? `Open ${detail}` : model.openStatus;
  const top = line ? `<p class="os-rg smalltxt nowrap">${escapeHtml(line)}</p>` : "";
  const rows = model.openingHours.map((row) => `<div class="hours-row os-sb"><span class="day">${escapeHtml(row.day)}</span><span class="time">${escapeHtml(row.hours)}</span></div>`).join("");
  return `<section class="band"${sectionAttrs(ed, "opening-hours", true)} style="min-height:213px; padding-bottom:15.9px; background:var(--secondary); color:var(--primary);">${top}<h2 class="h2 pop-sb">${copy("Opening hours")}</h2>${rows}</section>`;
}

function locationsBand(model: Model, ed: EditorMarks): string {
  const copy = siteCopy(model.language);
  if (!model.branches.length && !ed.on) return "";
  const cards = model.branches.map((branch, index) => [
    `<article class="photo-card"${itemAttr(ed, index)} style="width:323px; height:226px;"${analyticsAttr(model.analyticsActions, `branch:${index}`)}>`,
    branch.image ? photo(branch.image, model) : "",
    '<div class="tint"></div>',
    `<div class="ptxt" style="${inlineStart(model.language)}:12px; top:171px;">`,
    `<p class="os-sb body-lg text-1">${escapeHtml(branch.name)}</p>`,
    `<p class="os-rg caption text-2">${escapeHtml(branch.address)}</p>`,
    "</div>",
    "</article>",
  ].join("")).join("");
  return `<section class="band"${sectionAttrs(ed, "branches", true)} style="height:302px; background:var(--secondary);"><h2 class="h2 pop-sb" style="color:var(--primary);">${copy("Locations")}</h2><div class="carousel" data-carousel aria-label="${copy("Locations")}">${cards}${addCard(ed, "")}</div></section>`;
}

// The hidden placeholder keeps the id that faq.js and the payment layout look up when the owner hides the section.
const hiddenBand = (id: string) => `<section class="band" id="${id}" hidden></section>`;

function faqBand(model: Model, ed: EditorMarks): string {
  const copy = siteCopy(model.language);
  if (!model.faqs.length && !ed.on) return hiddenBand("faq-band");
  const items = model.faqs.map((faq, index) => {
    const n = index + 1;
    return [
      `<div class="faq-item"${itemAttr(ed, index)}>`,
      `<button class="faq-q" type="button" id="faq-q${n}" aria-expanded="false" aria-controls="faq-a${n}">${escapeHtml(faq.question)}</button>`,
      '<div class="faq-track"><div class="faq-clip"><div class="faq-row">',
      `<div class="faq-a" id="faq-a${n}" role="region" aria-labelledby="faq-q${n}">${escapeHtml(faq.answer)}</div>`,
      '<span class="faq-avatar" aria-hidden="true"></span>',
      "</div></div></div>",
      "</div>",
    ].join("");
  }).join("");
  return `<section class="band" id="faq-band"${sectionAttrs(ed, "faq", true)} style="min-height:288px; background:var(--secondary); color:var(--primary);"><h2 class="h2 pop-sb">${copy("FAQs")}</h2><div class="faq" id="faq">${items}${addCard(ed, "")}</div></section>`;
}

// A "Vodafone Cash" payments entry opens the Vodafone window once a wallet number is set (the same rule as the older renderer).
function paymentBand(model: Model, ed: EditorMarks): string {
  const copy = siteCopy(model.language);
  const methods = model.payments.map((image) => {
    const tracking = analyticsAttr(model.analyticsActions, `pay:${paymentMethod(image.alt)}`);
    if (model.vodafoneCash && ["vodafone cash", "فودافون كاش"].includes(image.alt.trim().toLowerCase())) {
      return `<button class="pay" type="button" data-md-trigger aria-controls="vf-sheet" aria-haspopup="dialog"${tracking}><img src="${siteAssetBase}/icon-vodafone.svg" alt=""><span>${copy("Vodafone Cash")}</span></button>`;
    }
    const method = paymentMethod(image.alt);
    const icon = method === "instapay" ? "instapay" : method === "vodafone_cash" ? "vodafone" : undefined;
    return `<div class="pay"${tracking}>${icon ? `<img src="${siteAssetBase}/icon-${icon}.svg" alt="">` : ""}<span>${escapeHtml(image.alt)}</span></div>`;
  });
  if (!methods.length && !ed.on) return hiddenBand("payment-band");
  return `<section class="band" id="payment-band"${sectionAttrs(ed, "payment-options", true)} style="height:115px; background:var(--primary);"><h2 class="h2 pop-sb" style="color:var(--white);">${copy("Payment options")}</h2><div style="display:flex; gap:8px; width:358px; height:39px;">${methods.join("")}${addCard(ed, "is-flex-row")}</div></section>`;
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
