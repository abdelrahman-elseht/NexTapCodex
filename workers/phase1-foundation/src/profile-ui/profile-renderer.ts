/** Public business profile, catalog, detail, and cart templates. */

export type ProfileLanguage = "en" | "ar";
export type ProfilePaletteId = "olive-ink" | "terracotta" | "harbor" | "berry";

const profilePaletteIds: readonly ProfilePaletteId[] = ["olive-ink", "terracotta", "harbor", "berry"];

function resolvePaletteId(paletteId?: string): ProfilePaletteId {
  return profilePaletteIds.includes(paletteId as ProfilePaletteId) ? paletteId as ProfilePaletteId : "olive-ink";
}

export interface ProfileImage {
  src: string;
  alt: string;
  mediaAssetId?: string;
}

export interface ProfileLink {
  label: string;
  href: string;
  icon?: string;
}

export interface ProfileNavigation {
  homeHref: string;
  catalogHref: string;
  cartHref: string;
}

export interface ProfileService {
  id: string;
  title: string;
  description: string;
  image: ProfileImage;
  detail?: string;
  actionLabel?: string;
}

export interface ProfileProduct {
  id: string;
  name: string;
  description: string;
  price: string;
  image: ProfileImage;
  category?: string;
  featured?: boolean;
  customizable?: boolean;
  options?: Array<{ name: string; values: string[] }>;
  analyticsTracked?: boolean;
}

export interface ProfileBranch {
  name: string;
  address: string;
  hours?: string;
  directionsHref: string;
  image?: ProfileImage;
}

export interface BusinessProfileViewModel {
  /** Stable published page identifier used only for selected interaction summaries. */
  analyticsPageId?: string;
  /** Action keys selected for analytics on this profile. */
  analyticsActions?: Array<"phone" | "whatsapp" | "directions">;
  paletteId?: ProfilePaletteId;
  language: ProfileLanguage;
  direction: "ltr" | "rtl";
  brandName: string;
  businessName: string;
  logo: ProfileImage;
  cover: ProfileImage;
  location: string;
  openStatus: string;
  rating: string;
  contact: { phone: string; whatsapp?: string; vcard?: string };
  actions: { directions: string; reviews?: string; catalogHref?: string };
  catalogEnabled?: boolean;
  update?: { label: string; age: string; message: string };
  services: ProfileService[];
  topPicks: ProfileProduct[];
  testimonials: Array<{ quote: string; author: string; rating?: string }>;
  about: { heading: string; body: string };
  gallery: ProfileImage[];
  socialLinks: ProfileLink[];
  openingHours: Array<{ day: string; hours: string }>;
  branches: ProfileBranch[];
  faqs: Array<{ question: string; answer: string }>;
  payments: ProfileImage[];
  footerLogo: ProfileImage;
  navigation?: ProfileNavigation;
  /** Figma's expanded profile frame opens this service detail over the page. */
  selectedServiceId?: string;
  serviceModalOpen?: boolean;
  mediaBasePath?: string;
}

export interface CatalogOffer {
  title: string;
  price: string;
  description: string;
  image: ProfileImage;
  actionLabel: string;
  badge?: string;
}

export interface CatalogViewModel {
  /** Stable published page identifier; omitted when publication has not supplied it. */
  analyticsPageId?: string;
  paletteId?: ProfilePaletteId;
  language: ProfileLanguage;
  direction: "ltr" | "rtl";
  brandName: string;
  heading: string;
  searchLabel: string;
  filterLabel: string;
  categories: Array<{ name: string; image: ProfileImage }>;
  offers: CatalogOffer[];
  products: ProfileProduct[];
  footerLogo: ProfileImage;
  selectedProductId?: string;
  cartHref?: string;
  navigation?: ProfileNavigation;
  mediaBasePath?: string;
}

export interface CartLine {
  product: ProfileProduct;
  quantity: number;
  selectedOptions?: string[];
}

export interface CartViewModel {
  paletteId?: ProfilePaletteId;
  language: ProfileLanguage;
  direction: "ltr" | "rtl";
  brandName: string;
  mode: "onsite" | "delivery" | "pickup";
  lines: CartLine[];
  subtotal: string;
  fees?: string;
  total: string;
  branch?: ProfileBranch;
  customerName?: string;
  noteLabel: string;
  disclaimer?: string;
  footerLogo: ProfileImage;
  navigation?: ProfileNavigation;
  paymentDetailsNote?: string;
  mediaBasePath?: string;
}

let activeMediaBasePath: string | undefined;

export type ProfileScreenViewModel =
  | { screen: "profile"; profile: BusinessProfileViewModel }
  | { screen: "catalog"; catalog: CatalogViewModel }
  | { screen: "cart"; cart: CartViewModel };

const assetRoot = "/profile-assets/";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

function imagePath(src: string): string {
  const cleanName = src.replace(/^\/+/, "").replace(/^profile-assets\//, "");
  if (/^[a-zA-Z0-9._-]+$/.test(cleanName)) return `${assetRoot}${cleanName}`;
  if (/^\/(?:profile-assets|media)\/[a-zA-Z0-9_./-]+$/.test(src) && !src.includes("..")) return src;
  try {
    const mediaUrl = new URL(src);
    if (mediaUrl.protocol === "https:" && mediaUrl.hostname === "media.nextap.services" && !mediaUrl.username && !mediaUrl.password) return mediaUrl.href;
  } catch {
    return "";
  }
  return "";
}

function viewImagePath(image: ProfileImage): string {
  if (!image.mediaAssetId) return imagePath(image.src);
  const escapedId = encodeURIComponent(image.mediaAssetId);
  return `${activeMediaBasePath || "/media"}/${escapedId}.avif`;
}

function safeHref(href: string): string {
  const allowedScheme = /^(https?:\/\/|tel:|mailto:|#|\/(?![\\/]))/i.test(href);
  const hasControlCharacter = Array.from(href).some((character) => {
    const codePoint = character.charCodeAt(0);
    return codePoint < 32 || codePoint === 127;
  });
  if (allowedScheme && !href.includes("\\") && !hasControlCharacter) return escapeHtml(href);
  return "#";
}

function img(image: ProfileImage, className = ""): string {
  const mediaAttribute = image.mediaAssetId ? ` data-media-asset-id="${escapeHtml(image.mediaAssetId)}"` : "";
  return `<img class="${escapeHtml(className)}" src="${escapeHtml(viewImagePath(image))}" alt="${escapeHtml(image.alt)}"${mediaAttribute} loading="lazy" decoding="async">`;
}

function icon(filename: string): string {
  return `<img src="${imagePath(filename)}" alt="" aria-hidden="true">`;
}

function heading(title: string, detail = "", link?: ProfileLink): string {
  const trailingContent = link
    ? `<a href="${safeHref(link.href)}">${escapeHtml(link.label)}</a>`
    : detail ? `<span>${escapeHtml(detail)}</span>` : "";
  return `<div class="section-heading"><h2>${escapeHtml(title)}</h2>${trailingContent}</div>`;
}

function footer(brand: string, logo: ProfileImage): string {
  return `<footer class="page-footer"><span>${escapeHtml(brand)}</span>${img(logo, "footer-logo")}</footer>`;
}

function profileFooter(profile: BusinessProfileViewModel): string {
  const contactHref = profile.contact.vcard || `tel:${profile.contact.phone}`;
  const directionsTracking = profile.analyticsActions?.includes("directions") ? ' data-analytics-action="directions"' : "";
  return `<footer class="page-footer" style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;min-height:0;align-items:center;padding:18px 16px"><nav aria-label="Profile actions" style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;color:var(--paper);font-size:10px"><button type="button" data-profile-share style="border:0;padding:0;background:none;color:inherit;font:inherit;cursor:pointer">Share profile</button><span aria-hidden="true">·</span><a href="${safeHref(contactHref)}">Save contact</a><span aria-hidden="true">·</span><a href="${safeHref(profile.actions.directions)}"${directionsTracking}>Get directions</a><span class="sr-only" data-profile-share-status aria-live="polite"></span></nav>${img(profile.footerLogo, "footer-logo")}</footer><script>(function(){const button=document.querySelector('[data-profile-share]');const status=document.querySelector('[data-profile-share-status]');button?.addEventListener('click',async()=>{if(navigator.share){try{await navigator.share({title:document.title,url:location.href});}catch(error){if(!(error instanceof DOMException&&error.name==='AbortError'))status.textContent='Unable to share profile.';}return;}if(navigator.clipboard){try{await navigator.clipboard.writeText(location.href);status.textContent='Profile link copied.';}catch{status.textContent='Copy the profile link from your browser address bar.';}return;}status.textContent='Copy the profile link from your browser address bar.';});})();</script>`;
}

function bottomNavigation(active: "home" | "catalog" | "cart", navigation?: ProfileNavigation, catalogEnabled = true, samePageProfile = false): string {
  const links = navigation || { homeHref: "#home", catalogHref: "#catalog", cartHref: "#cart" };
  const tabs = [
    { name: "Home", key: "home", href: links.homeHref, icon: "nav_icon_home.svg", active: "nav_tab_home_active.svg" },
    { name: "Catalog", key: "catalog", href: links.catalogHref, icon: "nav_icon_catalog.svg", active: "nav_tab_catalog_active.svg" },
    { name: "Cart", key: "cart", href: links.cartHref, icon: "nav_icon_cart.svg", active: "nav_tab_cart_active.svg" },
  ] as const;
  const visibleTabs = active === "home" && !catalogEnabled ? tabs.slice(0, 1) : tabs;
  const notch = active === "home" ? "nav_notch_home.svg" : active === "catalog" ? "nav_notch_catalog.svg" : "nav_notch_cart.svg";
  const linksMarkup = visibleTabs.map((tab) => samePageProfile && tab.key !== "cart"
    ? `<a class="bottom-tab${tab.key === active ? " is-active" : ""}" href="#${tab.key}" data-profile-view="${tab.key}"${tab.key === active ? ' aria-current="page"' : ""} aria-label="${tab.name}">${tab.key === active ? icon(tab.active) : `<img class="bottom-tab-icon" src="${imagePath(tab.icon)}" alt="" aria-hidden="true">`}<span class="sr-only">${tab.name}</span></a>`
    : tab.key === active
    ? `<a class="bottom-tab is-active" href="${safeHref(tab.href)}" aria-current="page" aria-label="${tab.name}">${icon(tab.active)}<span class="sr-only">${tab.name}</span></a>`
    : `<a class="bottom-tab" href="${safeHref(tab.href)}" aria-label="${tab.name}"><img class="bottom-tab-icon" src="${imagePath(tab.icon)}" alt="" aria-hidden="true"><span class="sr-only">${tab.name}</span></a>`
  ).join("");
  return `<nav class="bottom-navigation" aria-label="Business navigation"${samePageProfile ? ' data-profile-navigation' : ""}><img class="bottom-navigation-bar" src="${imagePath(notch)}" alt="" aria-hidden="true">${linksMarkup}</nav>`;
}

function documentShell(title: string, lang: ProfileLanguage, direction: "ltr" | "rtl", body: string, paletteId?: string): string {
  const safeTitle = escapeHtml(title);
  const safePaletteId = resolvePaletteId(paletteId);
  return `<!doctype html><html lang="${lang}" dir="${direction}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light"><title>${safeTitle}</title><link rel="stylesheet" href="${assetRoot}profile.css"><script src="${assetRoot}profile.js" defer></script></head><body><main class="page" data-palette="${safePaletteId}">${body}</main></body></html>`;
}

function brandBar(name: string): string {
  return `<header class="brand-bar"><span>${escapeHtml(name)}</span></header>`;
}

function actionTile(label: string, icon: string, href: string, analyticsAction?: "phone" | "whatsapp" | "directions", trackedActions: readonly string[] = []): string {
  const analyticsAttribute = analyticsAction && trackedActions.includes(analyticsAction) ? ` data-analytics-action="${analyticsAction}"` : "";
  return `<a class="action-tile" href="${safeHref(href)}"${analyticsAttribute}><img src="${imagePath(icon)}" alt="" aria-hidden="true"><span>${escapeHtml(label)}</span></a>`;
}

function serviceCard(service: ProfileService): string {
  return `<article class="service-card" id="service-${escapeHtml(service.id)}"><a class="service-card-link" href="#service-${escapeHtml(service.id)}" data-open-service="${escapeHtml(service.id)}" aria-label="${escapeHtml(service.title)} details">${img(service.image, "service-image")}<span class="photo-shade"></span><span class="service-copy"><strong>${escapeHtml(service.title)}</strong><span>${escapeHtml(service.description)}</span></span></a></article>`;
}

function productCard(product: ProfileProduct): string {
  return `<article class="pick-card">${img(product.image, "pick-image")}<span class="pick-shade"></span><div class="pick-copy"><div class="pick-title"><strong>${escapeHtml(product.name)}</strong><span>${escapeHtml(product.price)}</span></div><p>${escapeHtml(product.description)}</p></div></article>`;
}

function renderServiceDialog(profile: BusinessProfileViewModel): string {
  return profile.services.map((service) => {
    const showSelected = service.id === profile.selectedServiceId && profile.serviceModalOpen !== false;
    const hidden = showSelected ? "" : " hidden";
    const serviceImages = [service.image, ...profile.gallery].filter((image, index, images) =>
      images.findIndex((candidate) => candidate.src === image.src && candidate.mediaAssetId === image.mediaAssetId) === index,
    );
    const slides = serviceImages.map((image, index) => `<div data-service-slide="${index}"${index ? " hidden" : ""}>${img(image, "dialog-photo")}</div>`).join("");
    const thumbnails = serviceImages.map((image, index) => `<button type="button" data-service-thumb="${index}" aria-label="Show photo ${index + 1}" aria-pressed="${index === 0}" style="width:62px;height:58px;flex:0 0 62px;overflow:hidden;border:2px solid ${index === 0 ? "var(--wine)" : "transparent"};border-radius:10px;padding:0;background:var(--sand)"><img src="${escapeHtml(viewImagePath(image))}" alt="" aria-hidden="true" style="width:100%;height:100%;object-fit:cover"></button>`).join("");
    const dots = serviceImages.map((_, index) => `<button type="button" data-service-dot="${index}" aria-label="Show photo ${index + 1}" aria-pressed="${index === 0}" style="width:7px;height:7px;border:0;border-radius:50%;padding:0;background:${index === 0 ? "var(--wine)" : "rgba(73,16,36,.28)"}"></button>`).join("");
    const gallery = serviceImages.length > 1 ? `<div style="display:flex;align-items:center;justify-content:center;gap:14px;margin:10px 0 0"><button type="button" data-service-previous aria-label="Previous photo" style="border:0;background:transparent;color:var(--wine);font-size:22px">‹</button><div style="display:flex;align-items:center;gap:7px" aria-label="Photo selection">${dots}</div><button type="button" data-service-next aria-label="Next photo" style="border:0;background:transparent;color:var(--wine);font-size:22px">›</button></div><div style="display:flex;gap:8px;overflow:auto;margin-top:10px" aria-label="More photos">${thumbnails}</div>` : "";
    const bookingHref = profile.contact.whatsapp || `tel:${profile.contact.phone}`;
    const bookingLabel = profile.language === "ar" ? "احجز الآن" : "Book Now";
    const carouselScript = serviceImages.length > 1 ? `<script>(function(){const dialog=document.currentScript.previousElementSibling;if(!dialog)return;const slides=Array.from(dialog.querySelectorAll('[data-service-slide]'));const controls=Array.from(dialog.querySelectorAll('[data-service-dot],[data-service-thumb]'));let active=0;function show(index){active=(index+slides.length)%slides.length;slides.forEach((slide,i)=>{slide.hidden=i!==active});controls.forEach((control)=>{const selected=Number(control.dataset.serviceDot??control.dataset.serviceThumb)===active;control.setAttribute('aria-pressed',String(selected));if(control.hasAttribute('data-service-dot'))control.style.background=selected?'var(--wine)':'rgba(73,16,36,.28)';if(control.hasAttribute('data-service-thumb'))control.style.borderColor=selected?'var(--wine)':'transparent'})}dialog.addEventListener('click',(event)=>{const target=event.target;if(!(target instanceof Element))return;const dot=target.closest('[data-service-dot]');const thumb=target.closest('[data-service-thumb]');if(dot||thumb){show(Number((dot||thumb).dataset.serviceDot??(dot||thumb).dataset.serviceThumb));return}if(target.closest('[data-service-next]'))show(active+1);if(target.closest('[data-service-previous]'))show(active-1)});})();</script>` : "";
    const bookingAction = profile.contact.whatsapp ? "whatsapp" : "phone";
    const bookingTracking = profile.analyticsActions?.includes(bookingAction) ? ` data-analytics-action="${bookingAction}"` : "";
    return `<div class="dialog-backdrop service-dialog-backdrop" data-service-dialog="${escapeHtml(service.id)}" role="presentation"${hidden}${hidden ? "" : " data-initial-service"}><section class="service-dialog" role="dialog" aria-modal="true" aria-labelledby="service-dialog-title-${escapeHtml(service.id)}" tabindex="-1"><button class="dialog-close" type="button" aria-label="Close service details">${icon("920-1465_imgCodiconCloseCompact.svg")}</button><div class="service-dialog-gallery" style="position:relative">${slides}</div>${gallery}<div class="dialog-content"><h2 id="service-dialog-title-${escapeHtml(service.id)}">${escapeHtml(service.title)}</h2><p>${escapeHtml(service.detail || service.description)}</p><a class="primary-button" href="${safeHref(bookingHref)}"${bookingTracking}>${escapeHtml(bookingLabel)}</a></div></section></div>${carouselScript}`;
  }).join("");
}

export function renderProfilePage(viewModel: BusinessProfileViewModel): string {
  activeMediaBasePath = viewModel.mediaBasePath;
  const actionContact = `<section class="contact-band"><a class="contact-button" href="${safeHref(viewModel.contact.vcard || `tel:${viewModel.contact.phone}`)}"><img src="${imagePath("923-1951_imgAddToContactsIcon.svg")}" alt="" aria-hidden="true"><span>Add to contacts</span></a></section>`;
  const actions = `<nav class="quick-actions" aria-label="Business contact actions"${viewModel.analyticsPageId ? ` data-analytics-page-id="${escapeHtml(viewModel.analyticsPageId)}"` : ""}>${actionTile("CALL", "imgFluentCall28Regular.svg", `tel:${viewModel.contact.phone}`, "phone", viewModel.analyticsActions)}${viewModel.contact.whatsapp ? actionTile("WHATSAPP", "imgFa7BrandsWhatsapp.svg", viewModel.contact.whatsapp, "whatsapp", viewModel.analyticsActions) : ""}${actionTile("DIRECTIONS", "imgGroup.svg", viewModel.actions.directions, "directions", viewModel.analyticsActions)}${viewModel.actions.reviews ? actionTile("REVIEWS", "imgAntDesignGoogleOutlined.svg", viewModel.actions.reviews) : ""}</nav>`;
  const services = `<section class="section"><h2 class="section-title">Services</h2><div class="horizontal-rail service-rail">${viewModel.services.map(serviceCard).join("")}</div></section>`;
  const picks = `<section class="section picks-section">${heading("Top picks", "", viewModel.actions.catalogHref ? { label: "MENU", href: viewModel.actions.catalogHref } : undefined)}<div class="horizontal-rail picks-list">${viewModel.topPicks.map(productCard).join("")}</div></section>`;
  const reviews = `<section class="section reviews-section">${heading("Reviews")}<div class="horizontal-rail review-rail">${viewModel.testimonials.map((review, index) => `<figure class="review-card${index % 2 ? " review-card-gold" : ""}"><div class="stars" aria-label="${escapeHtml(review.rating || viewModel.rating)} out of 5">★★★★★</div><blockquote>“${escapeHtml(review.quote)}”</blockquote><figcaption>${escapeHtml(review.author)}</figcaption></figure>`).join("")}</div></section>`;
  const about = `<section class="section about-section"><h2 class="section-title">${escapeHtml(viewModel.about.heading)}</h2><p>${escapeHtml(viewModel.about.body)}</p></section>`;
  const gallery = `<section class="section gallery-section">${heading("Gallery")}<div class="horizontal-rail gallery-rail">${viewModel.gallery.map((image) => img(image, "gallery-image")).join("")}</div></section>`;
  const socials = `<section class="section socials-section">${heading("Social links")}<nav class="social-links" aria-label="Social media">${viewModel.socialLinks.map((link) => `<a class="social-link" href="${safeHref(link.href)}">${link.icon ? `<img src="${imagePath(link.icon)}" alt="" aria-hidden="true">` : ""}<span>${escapeHtml(link.label)}</span></a>`).join("")}</nav></section>`;
  const hours = `<section class="section hours-section">${heading("Opening hours")}<dl>${viewModel.openingHours.map((entry) => `<div><dt>${escapeHtml(entry.day)}</dt><dd>${escapeHtml(entry.hours)}</dd></div>`).join("")}</dl></section>`;
  const branches = `<section class="section branches-section">${heading("Locations")}<div class="horizontal-rail branch-rail">${viewModel.branches.map((branch) => `<article class="branch-card">${img(branch.image || viewModel.services[0]!.image, "branch-image")}<span class="branch-shade"></span><div class="branch-copy"><h3>${escapeHtml(branch.name)}</h3><p>${escapeHtml(branch.address)}</p></div><a href="${safeHref(branch.directionsHref)}" data-analytics-action="directions"><span class="sr-only">Get directions to ${escapeHtml(branch.name)}</span></a></article>`).join("")}</div></section>`;
  const faqs = `<section class="section faq-section">${heading("FAQs")}<div class="faq-list">${viewModel.faqs.map((faq) => `<details open><summary>${escapeHtml(faq.question)}</summary><p>${escapeHtml(faq.answer)}</p></details>`).join("")}</div></section>`;
  const payments = `<section class="section payment-section">${heading("Payment options")}<div class="payment-icons">${viewModel.payments.map((payment) => `<span>${img(payment, "payment-icon")}<small>${escapeHtml(payment.alt)}</small></span>`).join("")}</div><p class="payment-disclaimer">PAYMENT DETAILS ARE PROVIDED BY THE BUSINESS.<br>NexTap does not process payments.</p></section>`;
  const update = viewModel.update ? `<section class="urgent-update"><div><span>${escapeHtml(viewModel.update.label)}</span><small>${escapeHtml(viewModel.update.age)}</small></div><p>${escapeHtml(viewModel.update.message)}</p></section>` : "";
  const profileView = `<div data-profile-panel="home"><section class="profile-hero"><div class="hero-backdrop" style="background-image:url('${imagePath(viewModel.cover.src)}')"></div><header class="profile-brand"><span>${escapeHtml(viewModel.brandName)}</span></header><div class="hero-content">${img(viewModel.logo, "business-logo")}<h1>${escapeHtml(viewModel.businessName)}</h1><div class="hero-meta"><span>${icon("imgCarbonLocation.svg")}${escapeHtml(viewModel.location)}</span><span>${icon("imgCarbonTime.svg")}${escapeHtml(viewModel.openStatus)}</span><span class="rating">${icon("imgBiStarFill.svg")}${escapeHtml(viewModel.rating)}</span></div></div></section>${actionContact}${update}<section class="actions-wrap">${actions}</section>${services}${picks}${reviews}${about}${gallery}${socials}${hours}${branches}${faqs}${payments}${profileFooter(viewModel)}</div>`;
  const catalogView = viewModel.catalogEnabled !== false && viewModel.analyticsPageId
    ? `<section data-profile-panel="catalog" data-catalog-reference="/catalogs/${encodeURIComponent(viewModel.analyticsPageId)}/current.json" data-analytics-page-id="${escapeHtml(viewModel.analyticsPageId)}" hidden><header class="catalog-hero"><h1>Catalog</h1><p>Browse products from ${escapeHtml(viewModel.businessName)}</p></header><div data-catalog-content aria-live="polite"><p>Loading catalog…</p></div></section>`
    : "";
  const body = `${profileView}${catalogView}${renderServiceDialog(viewModel)}${bottomNavigation("home", viewModel.navigation, viewModel.catalogEnabled !== false, Boolean(catalogView))}`;
  return documentShell(viewModel.businessName, viewModel.language, viewModel.direction, body, viewModel.paletteId);
}

function offerCard(offer: CatalogOffer): string {
  return `<article class="offer-card">${img(offer.image, "offer-image")}<span class="offer-glass"></span>${offer.badge ? `<span class="offer-badge">${escapeHtml(offer.badge)}</span>` : ""}<div class="offer-copy"><div><h3>${escapeHtml(offer.title)}</h3><strong>${escapeHtml(offer.price)}</strong></div><p>${escapeHtml(offer.description)}</p><a href="#catalog-products" class="offer-action">${escapeHtml(offer.actionLabel)}</a></div></article>`;
}

function catalogItem(product: ProfileProduct): string {
  return `<article class="catalog-item" data-category="${escapeHtml(product.category || "")}" data-search="${escapeHtml(`${product.name} ${product.description} ${product.category || ""}`.toLocaleLowerCase())}"><a class="catalog-photo-link" href="#product-${escapeHtml(product.id)}" data-open-product="${escapeHtml(product.id)}"${product.analyticsTracked ? ` data-analytics-product="${escapeHtml(product.id)}"` : ""} aria-label="Details for ${escapeHtml(product.name)}">${img(product.image, "catalog-photo")}<span class="catalog-price">${escapeHtml(product.price)}</span></a><div class="catalog-info"><div><h3>${escapeHtml(product.name)}</h3><p>${escapeHtml(product.description)}</p></div><button class="add-product" type="button" data-product="${escapeHtml(product.id)}" aria-label="Add ${escapeHtml(product.name)} to cart">+</button></div></article>`;
}

function renderProductDialog(catalog: CatalogViewModel): string {
  return catalog.products.map((product) => {
    const options = (product.options || []).map((option) => `<fieldset style="display:grid;gap:8px;margin:18px 0 0;border:0;padding:0"><legend style="margin-bottom:6px;color:var(--wine);font-size:13px;font-weight:700">${escapeHtml(option.name)}</legend><div style="display:flex;flex-wrap:wrap;gap:8px">${option.values.map((value, index) => `<label class="option-row"><input type="radio" name="option-${escapeHtml(product.id)}-${escapeHtml(option.name)}" value="${escapeHtml(value)}" ${index === 0 ? "checked" : ""}><span>${escapeHtml(value)}</span></label>`).join("")}</div></fieldset>`).join("");
    const hidden = product.id === catalog.selectedProductId ? "" : " hidden";
    const quantityControls = `<div style="display:flex;align-items:center;justify-content:space-between;margin:20px 0 14px"><span style="color:var(--wine);font-size:13px;font-weight:700">Quantity</span><div style="display:flex;align-items:center;gap:16px"><button type="button" data-quantity-step="-1" aria-label="Decrease quantity" style="width:36px;height:36px;border:1px solid rgba(73,16,36,.2);border-radius:50%;background:transparent;color:var(--wine);font-size:20px">−</button><output data-quantity-value aria-live="polite">1</output><button type="button" data-quantity-step="1" aria-label="Increase quantity" style="width:36px;height:36px;border:1px solid rgba(73,16,36,.2);border-radius:50%;background:transparent;color:var(--wine);font-size:20px">+</button></div></div>`;
    const quantityScript = `<script>(function(){const dialog=document.currentScript.previousElementSibling;if(!dialog)return;let quantity=1;dialog.addEventListener('click',(event)=>{const target=event.target;if(!(target instanceof Element))return;const step=target.closest('[data-quantity-step]');if(!step)return;quantity=Math.max(1,quantity+Number(step.dataset.quantityStep));const output=dialog.querySelector('[data-quantity-value]');if(output)output.value=String(quantity)});})();</script>`;
    return `<div class="dialog-backdrop catalog-dialog-backdrop" data-product-dialog="${escapeHtml(product.id)}" role="presentation"${hidden}><section class="product-dialog" role="dialog" aria-modal="true" aria-labelledby="product-dialog-title-${escapeHtml(product.id)}" tabindex="-1"><button class="dialog-close" type="button" aria-label="Close product details">${icon("920-1465_imgCodiconCloseCompact.svg")}</button>${img(product.image, "product-detail-photo")}<div class="product-dialog-content"><div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px"><h2 id="product-dialog-title-${escapeHtml(product.id)}">${escapeHtml(product.name)}</h2><strong>${escapeHtml(product.price)}</strong></div><p>${escapeHtml(product.description)}</p>${options}${quantityControls}<button type="button" class="primary-button" data-product="${escapeHtml(product.id)}">Add to cart</button></div></section></div>${quantityScript}`;
  }).join("");
}

export function renderCatalogPage(viewModel: CatalogViewModel): string {
  activeMediaBasePath = viewModel.mediaBasePath;
  const categories = `<nav class="category-rail" aria-label="Categories">${viewModel.categories.map((category) => `<button type="button" class="category-chip" data-category-filter="${escapeHtml(category.name)}">${img(category.image, "category-image")}<span>${escapeHtml(category.name)}</span></button>`).join("")}</nav>`;
  const offers = `<section class="catalog-offers">${heading("Offers worth a pause", `${viewModel.offers.length} AVAILABLE`)}<div class="horizontal-rail offer-rail">${viewModel.offers.map(offerCard).join("")}</div></section>`;
  const products = `<section class="catalog-products" id="catalog-products"${viewModel.analyticsPageId ? ` data-analytics-page-id="${escapeHtml(viewModel.analyticsPageId)}"` : ""}>${heading("Explore the menu")}<div class="catalog-grid">${viewModel.products.map(catalogItem).join("")}</div><p class="empty-search" hidden>No menu items match this search.</p></section>`;
  const search = `<form class="catalog-search" role="search"><label class="sr-only" for="menu-search">${escapeHtml(viewModel.searchLabel)}</label><img src="${imagePath("920-1465_imgSearchIcon.svg")}" alt="" aria-hidden="true"><input id="menu-search" type="search" placeholder="${escapeHtml(viewModel.searchLabel)}" autocomplete="off"><button type="button" aria-label="${escapeHtml(viewModel.filterLabel)}" class="filter-button"><img src="${imagePath("920-1465_imgFilterIcon.svg")}" alt=""></button></form>`;
  const body = `${brandBar(viewModel.brandName)}<section class="catalog-hero"><h1>${escapeHtml(viewModel.heading)}</h1>${search}${offers}</section>${categories}${products}${viewModel.cartHref ? `<a class="cart-fab" href="${safeHref(viewModel.cartHref)}" aria-label="Open cart"><span class="cart-count" data-cart-count>0</span><span>View cart</span></a>` : ""}${footer(viewModel.brandName, viewModel.footerLogo)}${renderProductDialog(viewModel)}${bottomNavigation("catalog", viewModel.navigation)}`;
  return documentShell(`${viewModel.brandName} menu`, viewModel.language, viewModel.direction, body, viewModel.paletteId);
}

function cartLine(line: CartLine): string {
  const product = line.product;
  const name = escapeHtml(product.name);
  const details = line.selectedOptions?.length ? line.selectedOptions.map(escapeHtml).join(" · ") : escapeHtml(product.description);
  return `<article class="cart-line">${img(product.image, "cart-line-image")}<div class="cart-line-copy">
    <div class="cart-line-head"><h3>${name}</h3><strong>${escapeHtml(product.price)}</strong></div>
    <p>${details}</p>
    <div class="quantity-control">
      <span class="quantity-value">${icon("835-498_imgCiRemoveMinus.svg")}${line.quantity}${icon("835-498_imgCiAddPlus.svg")}</span>
      <span>${icon("835-498_imgIcOutlineModeEditOutline.svg")}Edit</span>
      <span>${icon("835-498_imgAntDesignDeleteOutlined.svg")}Remove</span>
    </div>
  </div></article>`;
}

const cartModes = [
  ["onsite", "On-site", "838-994_imgGroup.svg"],
  ["delivery", "Delivery", "844-1144_imgGroup1.svg"],
  ["pickup", "Pickup", "835-498_imgGroup1.svg"],
] as const;

function cartModeDetails(cart: CartViewModel): string {
  const options = cartModes.map(([mode, label, image]) =>
    `<span class="mode-option"${mode === cart.mode ? ' aria-current="true"' : ""}>${icon(image)}${label}</span>`
  );
  return `<section class="service-mode"><h2>How would you like to receive your order?</h2><div class="mode-options">${options.join("")}</div></section>`;
}

function cartDeliveryDetails(cart: CartViewModel): string {
  if (cart.mode === "onsite") return "";
  if (cart.mode === "delivery") {
    return `<section class="delivery-details"><h2>Delivery details</h2><p>${icon("844-1144_imgCarbonLocationFilled.svg")}${escapeHtml(cart.branch?.address || "Delivery address")}</p><p>${icon("844-1144_imgClarityBuildingLine.svg")}Apartment or unit</p><p>${icon("844-1144_imgVector.svg")}Delivery instructions</p></section>`;
  }
  return `<section class="delivery-details"><h2>Pickup details</h2><p>${icon("835-498_imgCarbonLocationFilled.svg")}${escapeHtml(cart.branch?.name || "Pickup location")}</p><p>${icon("835-498_imgGroup3.svg")}${escapeHtml(cart.branch?.hours || "Pickup time")}</p><p>${icon("835-498_imgBxUser.svg")}${escapeHtml(cart.customerName || "Your name")}</p></section>`;
}

function cartSummary(cart: CartViewModel): string {
  const lineTotals = cart.lines.map(({ product, quantity }) =>
    `<div><dt>${escapeHtml(product.name)} <small>×${quantity}</small></dt><dd>${escapeHtml(product.price)}</dd></div>`
  );
  const fees = cart.fees ? `<div><dt>${cart.mode === "delivery" ? "Delivery fees" : "Service fees"}</dt><dd>${escapeHtml(cart.fees)}</dd></div>` : "";
  return `<section class="cart-summary"><h2>Order Summary</h2><dl>${lineTotals.join("")}
    <div><dt>Subtotal</dt><dd>${escapeHtml(cart.subtotal)}</dd></div>
    ${fees}<div class="cart-total"><dt>Total</dt><dd>${escapeHtml(cart.total)}</dd></div>
    </dl>${cart.disclaimer ? `<p class="payment-disclaimer">${escapeHtml(cart.disclaimer)}</p>` : ""}</section>`;
}

export function renderCartPage(viewModel: CartViewModel): string {
  activeMediaBasePath = viewModel.mediaBasePath;
  const lines = viewModel.lines.map(cartLine).join("") || `<p class="cart-empty">Your cart is empty.</p>`;
  const body = `${brandBar(viewModel.brandName)}
    <header class="cart-heading"><h1>Review your items</h1></header>
    <section class="cart-lines" aria-label="Items in your cart">${lines}</section>
    ${cartModeDetails(viewModel)}${cartDeliveryDetails(viewModel)}
    <div class="cart-note">${icon("835-498_imgMdiCommentTextMultipleOutline.svg")}<label class="sr-only" for="order-note">Order note</label><input id="order-note" placeholder="${escapeHtml(viewModel.noteLabel)}"></div>
    ${cartSummary(viewModel)}
    ${viewModel.paymentDetailsNote ? `<p class="payment-details-note">${escapeHtml(viewModel.paymentDetailsNote)}</p>` : ""}
    ${footer(viewModel.brandName, viewModel.footerLogo)}${bottomNavigation("cart", viewModel.navigation)}`;
  return documentShell(`${viewModel.brandName} · Cart`, viewModel.language, viewModel.direction, body, viewModel.paletteId);
}

export function renderProfileScreen(viewModel: ProfileScreenViewModel): string {
  if (viewModel.screen === "profile") return renderProfilePage(viewModel.profile);
  if (viewModel.screen === "catalog") return renderCatalogPage(viewModel.catalog);
  return renderCartPage(viewModel.cart);
}
