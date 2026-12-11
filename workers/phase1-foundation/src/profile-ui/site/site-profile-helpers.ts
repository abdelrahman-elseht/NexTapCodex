// Small text and path helpers for the bound site profile: name splitting, paragraphs, icon paths, and status text.
// Owns shared image source attributes and small presentation helpers.
import { escapeHtml, type ProfileImage } from "../profile-view-model";
import type { SiteCopyLanguage } from "./site-copy";

export const siteAssetBase = "/profile-assets/site/assets";

/** Decorative glyphs defined once in the shared body overlays. */
export function siteGlyph(name: "arrow" | "call" | "contacts" | "directions" | "location" | "star" | "time" | "wifi", className = ""): string {
  return `<svg class="${className}" aria-hidden="true"><use href="#site-icon-${name}"/></svg>`;
}

/** The inline offset property for an absolutely positioned element. Arabic pages (RTL) use right with the same value:
 * an element in the same container keeps its distance from the start edge, and site-rtl.css mirrors the class-based rules. */
export function inlineStart(language: SiteCopyLanguage): "left" | "right" {
  return language === "ar" ? "right" : "left";
}

export function siteImageSrc(mediaBasePath: string | undefined, image: ProfileImage): string {
  if (!image.mediaAssetId) return image.src;
  const extension = image.mediaContentType === "image/webp" ? "webp" : "avif";
  return `${mediaBasePath ?? "/media"}/${encodeURIComponent(image.mediaAssetId)}.${extension}`;
}

export function siteImageSources(mediaBasePath: string | undefined, image: ProfileImage): string {
  const src = escapeHtml(siteImageSrc(mediaBasePath, image));
  const source2x = image.mediaAssetId
    ? image.mediaAsset2xId && siteImageSrc(mediaBasePath, { ...image, mediaAssetId: image.mediaAsset2xId })
    : image.src2x;
  return ` src="${src}"${source2x ? ` srcset="${src} 1x, ${escapeHtml(source2x)} 2x"` : ""}`;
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

/** Splits a name at its first line break ("Northside\nFlat White"); without one the head is empty. */
export function splitLineBreak(name: string): { head: string; tail: string } {
  const index = name.indexOf("\n");
  return index < 0 ? { head: "", tail: name.trim() } : { head: name.slice(0, index).trim(), tail: name.slice(index + 1).trim() };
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
