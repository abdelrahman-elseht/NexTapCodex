// Small text and path helpers for the bound site profile: name splitting, paragraphs, icon paths, and status text.
// Owns shared image source attributes and small presentation helpers.
import { validMediaPreview } from "../../domain/media-preview";
import { previewBackground } from "./photo-preview-svg";
import { escapeHtml, type BusinessProfileViewModel, type ProfileImage } from "../profile-view-model";
import { pageCopy } from "./site-copy";

export const siteAssetBase = "/profile-assets/site/assets";

/** Decorative glyphs defined once in the shared body overlays. */
export function siteGlyph(name: "arrow" | "call" | "contacts" | "directions" | "google" | "location" | "star" | "time" | "whatsapp" | "wifi", className = ""): string {
  return `<svg class="${className}" aria-hidden="true"><use href="#site-icon-${name}"/></svg>`;
}

/** Whether the page has a menu (its second tab): the owner's switch, then what the business type shows. */
export const hasCatalog = (model: BusinessProfileViewModel) => model.catalogEnabled !== false && model.presentation?.preset.sections.catalog !== false;

/** Whether it has a cart (its third tab), which needs a menu. */
export const hasCart = (model: BusinessProfileViewModel) => hasCatalog(model) && model.presentation?.preset.sections.cart !== false;

/** The one small way from Home to the menu, which home.js opens. A café or restaurant calls it the menu; any other business says "See all". */
export function menuButton(model: BusinessProfileViewModel): string {
  const type = model.presentation?.preset.id ?? "general";
  return `<button class="menu-btn" type="button" data-open-menu>${escapeHtml(pageCopy(model)(type === "general" || type === "restaurant" ? "Menu" : "See all"))}`
    + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>';
}

/** An empty 1x1 GIF: what a photo shows when its saved address is not one a page may load. */
const BLANK_IMAGE = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";

/** A photo address the page may load: this site's own path, an https address or an inline image; nothing else (no
 * javascript:, plain http or protocol-relative "//" address). */
export function safeImageSrc(src: string): string {
  const value = src.trim();
  if (/^\/(?![/\\])/.test(value) || /^https:\/\/[^\s\\]+$/i.test(value) || /^data:image\/(?:png|gif|jpeg|webp|avif|svg\+xml);/i.test(value)) return value;
  return BLANK_IMAGE;
}

export function siteImageSrc(mediaBasePath: string | undefined, image: ProfileImage): string {
  if (!image.mediaAssetId) return safeImageSrc(image.src);
  const extension = image.mediaContentType === "image/webp" ? "webp" : "avif";
  return `${mediaBasePath ?? "/media"}/${encodeURIComponent(image.mediaAssetId)}.${extension}`;
}

/** The src attribute of a page photo: one stored file per slot (sized for phone screens; desktops scale it down). */
export function siteImageSources(mediaBasePath: string | undefined, image: ProfileImage): string {
  return ` src="${escapeHtml(siteImageSrc(mediaBasePath, image))}"`;
}

/** The class of a photo that has a blurred preview: " pv" (site.css sets how the background fits), or nothing. Joined to the img's own class. */
export function sitePreviewClass(image: ProfileImage): string {
  return validMediaPreview(image.preview) ? " pv" : "";
}

/** The style attribute that paints the photo's blurred preview under it while the file downloads (with sitePreviewClass); nothing without a preview. */
export function sitePreviewStyle(image: ProfileImage): string {
  const preview = validMediaPreview(image.preview);
  return preview ? ` style="background-image:${previewBackground(preview)}"` : "";
}

/** The larger file of an image (the logo's enlarged view); the image's own file when it has none. */
export function siteLargeImageSrc(mediaBasePath: string | undefined, image: ProfileImage): string {
  if (image.mediaLargeAssetId) {
    const extension = image.mediaLargeContentType === "image/webp" ? "webp" : "avif";
    return `${mediaBasePath ?? "/media"}/${encodeURIComponent(image.mediaLargeAssetId)}.${extension}`;
  }
  return image.mediaAssetId ? siteImageSrc(mediaBasePath, image) : image.srcLarge || image.src;
}

const iconFile = /^[\w.-]+\.svg$/;
const iconPath = /^\/profile-assets\/[\w./-]+\.svg$/;

/** Icon source from a bare file name ("icon-call.svg") or a /profile-assets/ path; anything else returns undefined. */
export function siteIconSrc(file: string | undefined): string | undefined {
  if (!file) return undefined;
  if (iconPath.test(file) && !file.includes("..")) return file;
  return iconFile.test(file) ? `${siteAssetBase}/${file}` : undefined;
}

/** Blank-line separated paragraphs, trimmed; empty paragraphs are dropped. */
export function paragraphsOf(body: string): string[] {
  return body.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
}

/** Splits "<status> · <detail>" (the open-status text); a missing detail is an empty string. */
export function openStatusParts(openStatus: string): { status: string; detail: string } {
  const [status = "", ...rest] = openStatus.split(" · ");
  return { status: status.trim(), detail: rest.join(" · ").trim() };
}

/** The open status translated with the page copy: "Open now" and "until 5:00 PM" (the time stays as the owner wrote it). */
export function openStatusText(openStatus: string, copy: (key: string, values?: Record<string, string | number>) => string): { status: string; detail: string } {
  const { status, detail } = openStatusParts(openStatus);
  const until = /^until (.+)$/.exec(detail);
  return { status: copy(status), detail: until?.[1] ? copy("until {time}", { time: until[1] }) : detail };
}

/** Number of filled stars for a rating string such as "4.5"; five when missing or not a number. */
export function starCount(rating: string | undefined): number {
  const value = Number(rating);
  return rating && Number.isFinite(value) ? Math.min(5, Math.max(0, Math.round(value))) : 5;
}

/** The analytics marker for a tracked action (profile-tracking.ts ids), or "" when the owner did not select it. */
export function analyticsAttr(analyticsActions: string[] | undefined, action: string): string {
  return analyticsActions?.includes(action) ? ` data-analytics-action="${action}"` : "";
}
