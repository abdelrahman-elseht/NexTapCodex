import type { RendererMediaReference } from "../../publication-contracts";
import type { PublicationSnapshotInput } from "../../publication-snapshot";
import {
  defaultProfilePaletteId,
  defaultProfileTemplateId,
  getProfilePalette,
  getProfileTemplate,
} from "../../../../../src/lib/business/profile-registry";
import { renderFaqSection } from "./faq";
import { renderCardsSection } from "./cards";
import { renderGallerySection } from "./gallery";
import { renderTestimonialsSection } from "./testimonials";
import { renderCatalogExperience } from "./catalog";
import { renderCatalogCartScript } from "./catalog-cart";
import { renderProfile, renderProfileQuickActions, renderProfileStyles } from "./profile";

const supported = new Set(["hero", "about", "hours", "contact", "quick_actions", "social", "payments", "links", "services", "gallery", "reviews", "branch", "featured_items", "faq", "testimonials", "announcements", "offers"]);
type Section = Record<string, unknown> & { kind: string; title?: string; position?: number; enabled?: boolean; content?: Record<string, unknown> };
type RenderOptions = { mediaReferences?: readonly RendererMediaReference[]; mediaBaseUrl?: string; contactPath?: string; webAnalyticsToken?: string };
export class PublicationRenderError extends Error {
  readonly code = "gallery_media_unresolved" as const;
  constructor(readonly galleryEntryId: string) {
    super(`Gallery entry ${galleryEntryId || "(unknown)"} has no resolved owned-media reference.`);
    this.name = "PublicationRenderError";
  }
}
type CanonicalSnapshot = Omit<PublicationSnapshotInput, "page" | "contactProjection"> & {
  page: { hasMenu?: boolean; has_menu?: boolean; slug?: string; [key: string]: unknown };
  contact?: PublicationSnapshotInput["contactProjection"];
  contactProjection?: PublicationSnapshotInput["contactProjection"];
};

const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const str = (value: unknown) => typeof value === "string" ? value.trim() : "";
const safeHref = (value: unknown) => {
  const raw = str(value);
  if (!raw || /[\u0000-\u0020\\]/.test(raw)) return "";
  if (/^(tel:|mailto:)/i.test(raw)) return raw;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try { const url = new URL(raw); return url.protocol === "https:" ? raw : ""; } catch { return ""; }
};
const list = (v: unknown): Record<string, unknown>[] => Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x)) : [];

function mediaUrl(ref: RendererMediaReference, options: RenderOptions): string {
  if (!options.mediaBaseUrl) throw new TypeError("mediaBaseUrl is required when public media references are supplied.");
  let base: URL;
  try { base = new URL(options.mediaBaseUrl); } catch { throw new TypeError("mediaBaseUrl must be an absolute HTTPS URL."); }
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) throw new TypeError("mediaBaseUrl must be an absolute HTTPS URL.");
  return `${base.href.replace(/\/$/, "")}/${ref.publicKey.split("/").map(encodeURIComponent).join("/")}`;
}

function responsiveImage(refs: readonly RendererMediaReference[], alt: unknown, options: RenderOptions, loading: "eager" | "lazy"): string {
  if (!refs.length) return "";
  const sources = refs.map(ref => ({ ref, src: mediaUrl(ref, options), width: ref.width ?? Number(ref.publicKey.match(/-(\d+)\.webp$/)?.[1]) }))
    .sort((left, right) => left.width - right.width);
  const variants = sources.filter(({ width }) => Number.isFinite(width) && width > 0);
  const srcset = variants.length > 1
    ? ` srcset="${variants.map(({ src, width }) => `${esc(src)} ${width}w`).join(", ")}"`
    : "";
  const largest = variants.at(-1) ?? sources[0];
  const dimensions = largest.ref.width && largest.ref.height
    ? ` width="${largest.ref.width}" height="${largest.ref.height}"`
    : "";
  const priority = loading === "eager" ? " fetchpriority=\"high\"" : "";
  return `<img loading="${loading}"${priority} src="${esc(largest.src)}"${dimensions}${srcset} alt="${esc(alt)}">`;
}

function renderImage(mediaId: unknown, alt: unknown, options: RenderOptions, loading: "eager" | "lazy" = "lazy"): string {
  const id = str(mediaId);
  if (!id) return "";
  const refs = (options.mediaReferences || []).filter((reference) => reference.sourceMediaId === id);
  return responsiveImage(refs, alt, options, loading);
}

function renderItems(items: Record<string, unknown>[], lang: string): string {
  return items.filter(item => item.enabled !== false).map(item => {
    const label = str(item.label) || str(item.title) || str(item.provider);
    const value = str(item.value);
    const href = safeHref(item.href) || safeHref(item.url) || (item.provider === "phone" || item.provider === "call" ? safeHref(`tel:${value.replace(/[^+\d]/g, "")}`) : "");
    const text = [label, value && item.provider !== "payments" ? value : "", str(item.subtitle), str(item.badge)].filter(Boolean).map(esc).join(" · ");
    if (!text && !href) return "";
    return `<li>${href ? `<a href="${esc(href)}">${text || esc(label || (lang === "ar" ? "فتح الرابط" : "Open link"))}</a>` : text}</li>`;
  }).filter(Boolean).join("");
}

function renderSection(section: Section, lang: "en" | "ar", options: RenderOptions): string {
  const image = (mediaId: unknown, alt: unknown, loading: "eager" | "lazy" = "lazy") => renderImage(mediaId, alt, options, loading);
  if (section.kind === "services" || section.kind === "featured_items" || section.kind === "announcements" || section.kind === "offers") {
    return renderCardsSection(section, lang, (mediaId, alt) => image(mediaId, alt), safeHref);
  }
  if (section.kind === "gallery") {
    try {
      return wrapSection(section, renderGallerySection(section, lang, (mediaId, alt, loading) => image(mediaId, alt, loading)));
    } catch (error) {
      if (error && typeof error === "object" && "galleryEntryId" in error) {
        throw new PublicationRenderError(String(error.galleryEntryId ?? ""));
      }
      throw error;
    }
  }
  if (section.kind === "faq") return wrapSection(section, renderFaqSection(section, lang));
  if (section.kind === "testimonials") return wrapSection(section, renderTestimonialsSection(section, lang));

  const content = section.content || {};
  const description = str(content.description);
  const items = renderItems(list(content.cards).length ? list(content.cards) : list(content.items), lang);
  let body = "";
  switch (section.kind) {
    case "hero": return "";
    case "quick_actions": return renderProfileQuickActions(section, lang, safeHref, esc);
    case "about": body = description ? `<p>${esc(description)}</p>` : ""; break;
    case "contact": {
      const address = str(content.address);
      const maps = safeHref(content.mapsUrl);
      body = `${address ? `<p>${esc(address)}</p>` : ""}${maps ? `<p><a href="${esc(maps)}">${lang === "ar" ? "الاتجاهات" : "Directions"}</a></p>` : ""}`;
      break;
    }
    default: body = items ? `<ul>${items}</ul>` : description ? `<p>${esc(description)}</p>` : "";
  }
  return body || str(section.title) ? wrapSection(section, body) : "";
}

function wrapSection(section: Section, body: string): string {
  if (!body) return "";
  const heading = str(section.title) ? `<h2>${esc(str(section.title))}</h2>` : "";
  return `<section id="${esc(str(section.key) || section.kind)}" class="profile-content-section profile-content-${esc(section.kind)}">${heading}${body}</section>`;
}

/** Render a validated immutable publication snapshot to self-contained static HTML. */
export function renderPublicationHtml(snapshot: PublicationSnapshotInput | CanonicalSnapshot, options: RenderOptions = {}): string {
  const page = snapshot?.page as CanonicalSnapshot["page"] | undefined;
  const hasMenu = page?.hasMenu ?? page?.has_menu;
  if (!snapshot || !page || typeof hasMenu !== "boolean") throw new TypeError("A validated publication snapshot is required.");
  if (options.mediaReferences?.length && !options.mediaBaseUrl) throw new TypeError("mediaBaseUrl is required when public media references are supplied.");
  const sections = (snapshot.sections || []).filter((section): section is Section => !!section && typeof section === "object" && section.enabled !== false && supported.has(str(section.kind))).sort((a, b) => Number(a.position || 0) - Number(b.position || 0));
  const hero = sections.find(section => section.kind === "hero");
  const language: "ar" | "en" = str(hero?.content?.language) === "ar" ? "ar" : "en";
  const direction = language === "ar" ? "rtl" : "ltr";
  const business = snapshot.business || {};
  const template = getProfileTemplate(str(page.template)) || getProfileTemplate(defaultProfileTemplateId)!;
  const palette = getProfilePalette(str(page.paletteId) || defaultProfilePaletteId)
    || getProfilePalette(defaultProfilePaletteId)!;
  const name = str(business.name) || (language === "ar" ? "الملف غير متاح" : "Profile unavailable");
  const category = str(business.category);
  const market = [str(business.city), str(business.province)].filter(Boolean).join(" / ") || str(business.market);
  const contact = (snapshot as CanonicalSnapshot).contact || snapshot.contactProjection;
  const contactHref = options.contactPath || `/b/${encodeURIComponent(str(page.slug))}/contact.vcf`;
  const contactSection = sections.find((section) => section.kind === "contact");
  const hoursSection = sections.find((section) => section.kind === "hours");
  const reviewsSection = sections.find((section) => section.kind === "reviews");
  const hoursContent = hoursSection?.content || {};
  const heroContent = hero?.content || {};
  const location = str(heroContent.location) || str(contactSection?.content?.address);
  const opening = str(heroContent.openingSummary) || str(hoursContent.openingSummary);
  const ratingValue = Number(heroContent.rating);
  const rating = heroContent.ratingVerified === true && Number.isFinite(ratingValue) && ratingValue > 0
    ? ratingValue.toFixed(1)
    : "";
  const catalog = snapshot.catalogPayload;
  const catalogUrl = validCatalogPayloadReference(catalog) && options.mediaBaseUrl
    ? catalogPayloadUrl(options.mediaBaseUrl, catalog.key)
    : null;
  const offersForCatalog = catalogUrl
    ? sections.filter((section) => section.kind === "offers").map((section) => renderCardsSection({
      ...section,
      title: language === "ar" ? "عروض تستحق التوقف" : "Offers worth a pause",
    }, language, (mediaId, alt) => renderImage(mediaId, alt, options), safeHref)).join("")
    : "";
  const profileSections = sections
    .filter((section) => !offersForCatalog || section.kind !== "offers")
    .map((section) => renderSection(section, language, options)).join("");
  const hasQuickActions = profileSections.includes("data-profile-actions");
  const profile = renderProfile({ name, category, market, slug: str(page.slug), hasMenu, language, location, opening, rating, hero, contact, contactHref, contactAddressUrl: safeHref(contactSection?.content?.mapsUrl), reviewsUrl: safeHref(reviewsSection?.content?.url), hasQuickActions, sectionsHtml: profileSections, renderImage: (mediaId, alt, loading) => renderImage(mediaId, alt, options, loading), safeHref, escapeHtml: esc });
  const actionAnalytics = profile.includes("data-profile-action=")
    ? `<script>${renderActionAnalyticsScript()}</script>`
    : "";
  const catalogHtml = catalogUrl
    ? `${renderCatalogExperience({ businessId: String(page.businessId ?? ""), businessName: name, market, payloadUrl: catalogUrl, language, offersHtml: offersForCatalog })}<script>${renderCatalogCartScript({ businessId: String(page.businessId ?? ""), language, whatsappNumber: whatsappNumber(snapshot as PublicationSnapshotInput) })}</script>`
    : "";
  const profileView = `<section id="public-profile-view" data-public-view-panel="profile" data-profile-template="${esc(template.id)}" data-profile-emphasis="${esc(template.layout.emphasis)}" data-profile-density="${esc(template.layout.density)}" dir="${direction}">${profile}</section>`;
  const body = catalogHtml ? `${profileView}${catalogHtml}` : profileView;
  const styles = `${renderProfileStyles()}${renderDesignStyles(template.id, template.layout.emphasis, template.layout.density, palette.tokens)}`;
  const webAnalytics = renderWebAnalyticsBeacon(options.webAnalyticsToken);
  return `<!doctype html><html lang="${language}" dir="${direction}"${catalogHtml ? " class=\"has-catalog\"" : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(name)}</title><style>${styles}</style></head><body><main>${body}</main>${actionAnalytics}${webAnalytics}</body></html>`;
}

function renderWebAnalyticsBeacon(token: string | undefined): string {
  if (!token?.trim()) return "";
  const beacon = esc(JSON.stringify({ token: token.trim() }));
  return `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon="${beacon}"></script>`;
}

function renderActionAnalyticsScript(): string {
  return `
    (() => {
      const endpoint = "/api/analytics/action";
      document.addEventListener("click", event => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const link = target.closest("a[data-profile-action]");
        if (!link) return;
        const action = link.getAttribute("data-profile-action");
        if (!["phone", "whatsapp", "directions"].includes(action)) return;
        const payload = JSON.stringify({ path: location.pathname, action });
        if (navigator.sendBeacon?.(endpoint, new Blob([payload], { type: "application/json" }))) return;
        void fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: payload,
          keepalive: true,
          credentials: "same-origin",
        }).catch(() => {});
      });
    })();
  `;
}

function renderDesignStyles(
  templateId: string,
  emphasis: string,
  density: string,
  tokens: Record<string, string>,
): string {
  const token = (name: string, fallback: string) => {
    const value = tokens[name];
    return /^#[\da-f]{6}$/i.test(value || "") ? esc(value) : fallback;
  };
  const template = esc(templateId);
  const layout = esc(emphasis);
  const spacing = density === "compact" ? "16px" : "22px";
  return `
    :root {
      --profile-background: ${token("background", "#FFFFFF")};
      --profile-surface: ${token("surface", "#F4F7F3")};
      --profile-text: ${token("text", "#1B261E")};
      --profile-muted-text: ${token("mutedText", "#46564A")};
      --profile-accent: ${token("accent", "#176B52")};
      --profile-accent-text: ${token("accentText", "#FFFFFF")};
      --profile-border: ${token("border", "#C6D4C9")};
    }
    #public-profile-view { background: var(--profile-background); color: var(--profile-text); }
    #public-profile-view .profile-actions-section,
    #public-profile-view .profile-card-section,
    #public-profile-view section[id],
    #public-catalog-view[data-public-view-panel="catalog"],
    #public-cart-view[data-public-view-panel="cart"] {
      background: var(--profile-background);
      color: var(--profile-text);
    }
    #public-profile-view .profile-actions-section h2,
    #public-profile-view .profile-card-section h2,
    #public-profile-view section[id] h2 { color: var(--profile-text); }
    #public-profile-view .profile-action,
    #public-profile-view .testimonial { background: var(--profile-surface); color: var(--profile-text); }
    #public-profile-view .profile-contact-band,
    #public-profile-view .profile-menu-cta { background: var(--profile-accent); color: var(--profile-accent-text); }
    #public-profile-view .profile-contact-button,
    #public-profile-view .profile-menu-cta a,
    #public-profile-view .profile-footer { background: var(--profile-text); color: var(--profile-accent-text); }
    #public-profile-view .profile-contact-button:hover,
    #public-profile-view .profile-menu-cta a:hover { filter: brightness(.9); }
    #public-profile-view .profile-hero { border-bottom: 4px solid var(--profile-accent); }
    #public-profile-view .profile-content-section { padding-block: ${spacing}; }
    #public-profile-view[data-profile-template="${template}"][data-profile-emphasis="${layout}"] .profile-hero { min-height: ${density === "compact" ? "405px" : "467px"}; }
    #public-profile-view[data-profile-template="restaurant"] .profile-menu-cta { order: -1; }
    #public-profile-view[data-profile-template="salon"] .profile-content-services { border-inline-start: 4px solid var(--profile-accent); }
    #public-profile-view[data-profile-template="cafe"] .profile-content-hours { background: var(--profile-surface); }
    #public-profile-view[data-profile-template="professional"] .profile-content-about { border-inline-start: 3px solid var(--profile-accent); }
    #public-profile-view[data-profile-template="retail"] .profile-content-services { border-block: 1px solid var(--profile-border); }
  `;
}

function validCatalogPayloadReference(value: unknown): value is NonNullable<PublicationSnapshotInput["catalogPayload"]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const reference = value as Record<string, unknown>;
  const keyMatch = typeof reference.key === "string"
    ? /^catalog\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)\/([a-f0-9]{64})\.json$/.exec(reference.key)
    : null;
  return keyMatch !== null && typeof reference.sha256 === "string" && keyMatch[3] === reference.sha256
    && Number.isSafeInteger(reference.byteLength) && Number(reference.byteLength) >= 0
    && Number.isSafeInteger(reference.catalogRevision) && Number(reference.catalogRevision) >= 0;
}

function catalogPayloadUrl(baseUrl: string, key: string): string {
  const base = new URL(baseUrl);
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) throw new TypeError("Public media base URL must be HTTPS.");
  return `${base.href.replace(/\/$/, "")}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

function whatsappNumber(snapshot: PublicationSnapshotInput): string {
  const contact = snapshot.contactProjection;
  const whatsappField = contact?.fields?.find((field) => field.phoneType === "whatsapp" || field.kind === "whatsapp");
  const candidate = whatsappField?.value ?? (typeof snapshot.business?.whatsapp === "string" ? snapshot.business.whatsapp : "");
  const digits = candidate.replace(/[^+\d]/g, "").replace(/^\+/, "");
  return /^\d{8,15}$/.test(digits) ? digits : "";
}
