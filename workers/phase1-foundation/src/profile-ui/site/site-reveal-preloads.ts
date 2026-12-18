// What the customer page's head asks for early so the page is ready when the intro opens its panels (about 6.7 s on a
// 3G line): the catalog group's files (the lazy loader would start them only after first-view.js has run) and the photo
// of the first Top picks card (catalog.js would start it only once it has built the card).
// Owns the list of preloaded catalog files and the first-offer photo pick. Excludes the shell (render-site-page.ts), the
// lazy loader's own order (public/profile-assets/site/lazy-loader.js GROUPS.catalog, which tests/unit/site-reveal-preloads.test.ts keeps equal to this list),
// and the offer mapping itself (public/profile-assets/site/catalog-data.js, whose first live bundle and photo address this mirrors).
// Hashed names: publication-site-assets.ts renames the href of each script and style link below like any other page file.

import type { SiteData } from "./site-data";
import { siteImageSrc } from "./site-profile-helpers";
import type { BusinessProfileViewModel, ProfileImage } from "../profile-view-model";

const base = "/profile-assets/site";
/** The files of lazy-loader.js GROUPS.catalog, in its order (the stylesheet first, as the group loads it). */
export const CATALOG_GROUP_FILES = ["site-overlay.css", "catalog-data.js", "select-pill.js", "morph-dialog.js", "catalog.js"] as const;

/** The address catalog.js gives the first live bundle offer's photo (its Top picks first card), or null when there is none. */
export function firstOfferPhoto(data: SiteData, now = Date.now()): string | null {
  const bundles = data.liveOffers ? data.liveOffers.offers : data.catalog.offers ?? [];
  const productPhoto = new Map(data.catalog.products.map((product) => [product.id, product.imageAssetId] as const));
  for (const bundle of bundles) {
    if (!(Date.parse(bundle.endsAtUtc) > now)) continue;
    const members = bundle.productIds.filter((id) => productPhoto.has(id));
    if (members.length === 0) continue;
    const assetId = bundle.imageAssetId || productPhoto.get(members[0] ?? "");
    if (!assetId) return null;
    return data.media[assetId] ?? `/media/${encodeURIComponent(assetId)}.avif`;
  }
  return null;
}

const attribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** An AVIF photo's preload names its type: a phone that cannot show AVIF skips it (it shows the WebP twin, or nothing for a
 *  photo without one) instead of downloading a file it cannot draw. */
const imageLink = (href: string) => `<link rel="preload" href="${attribute(href)}" as="image"${/\.avif$/.test(href) ? ' type="image/avif"' : ""} fetchpriority="high">`;
const photoSrc = (model: BusinessProfileViewModel, image: ProfileImage) => (image.src || image.mediaAssetId ? [siteImageSrc(model.mediaBasePath, image)] : []);

/**
 * The photos of the first screen, in the order they matter when the panels open: the cover, the logo and the first two Services
 * cards. Empty slots are skipped. The quick-action icons are inline (the page's symbol sprite), so they need no request. These sit
 * ahead of the page scripts and the catalog in the head, because on a 3G line each request waits behind the ones before it.
 */
export function siteFirstScreenPreloads(model: BusinessProfileViewModel): string[] {
  const services = model.services.slice(0, 2).flatMap((service) => photoSrc(model, service.image));
  return [...photoSrc(model, model.cover), ...photoSrc(model, model.logo), ...services].map(imageLink);
}

/** Head links for a page with a catalog; the photo link is left out when no offer is live. */
export function siteRevealPreloads(data: SiteData): string[] {
  const files = CATALOG_GROUP_FILES.map((file) => file.endsWith(".css")
    ? `<link rel="preload" href="${base}/${file}" as="style" fetchpriority="high">`
    : `<link rel="preload" href="${base}/${file}" as="script" fetchpriority="high">`);
  const photo = firstOfferPhoto(data);
  return [...files, ...(photo ? [imageLink(photo)] : [])];
}
