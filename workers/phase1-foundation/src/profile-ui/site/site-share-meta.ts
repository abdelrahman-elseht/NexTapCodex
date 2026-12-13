// Link preview tags of the public page (WhatsApp, Facebook, X and other apps that read Open Graph): description, og:* and
// twitter:* in the document head. Business-level values only (name, About text, cover or logo); never guest data.
// Owns the choice of preview text and image and their absolute URLs; excludes the rest of the head (render-site-page.ts).
// The free-item page (free-item-page.ts) passes its own title and description; image and site name come from here too.
import { escapeHtml, type BusinessProfileViewModel, type ProfileImage } from "../profile-view-model";
import { PHOTO_SLOT_PIXELS, SHARE_IMAGE_PIXELS } from "../../domain/media-slots";
import { siteImageSrc, siteLargeImageSrc } from "./site-profile-helpers";

const DESCRIPTION_MAX = 160;

/** The model fields a preview reads; the free-item page builds just these from the published snapshot. */
export type ShareModel = Pick<BusinessProfileViewModel, "businessName" | "language" | "logo" | "cover" | "mediaBasePath"> & { about?: { body: string } | undefined };

/** The page's own absolute https URL (origin, path and query), or null for anything else, so no relative or http URL is ever shared. */
export function shareablePageUrl(pageUrl: string | null | undefined): URL | null {
  if (!pageUrl) return null;
  try {
    const url = new URL(pageUrl);
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/** One short honest line: the About text (whitespace folded, cut at a word near 160 characters), else a plain fallback. */
export function shareDescription(model: ShareModel): string {
  const about = (model.about?.body ?? "").replace(/\s+/g, " ").trim();
  if (!about) return model.language === "ar" ? `القائمة والعروض والطلبات في ${model.businessName}` : `Menu, offers and orders at ${model.businessName}`;
  if (about.length <= DESCRIPTION_MAX) return about;
  const cut = about.slice(0, DESCRIPTION_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > DESCRIPTION_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s.,;:،-]+$/, "")}…`;
}

const hasFile = (image: ProfileImage | undefined): image is ProfileImage => Boolean(image && (image.mediaAssetId || image.src));

/** An absolute https URL for a page-relative path ("/media/x.avif") or an https URL; null for data:, protocol-relative or other URLs. */
function absoluteImageUrl(path: string, origin: string): string | null {
  if (/^\/(?!\/)/.test(path)) return `${origin}${path}`;
  return shareablePageUrl(path)?.href ?? null;
}

interface ShareImage { url: string; alt: string; type?: string; width?: number; height?: number; large: boolean }

// WhatsApp shows no AVIF or WebP preview, so a JPEG comes first. An uploaded cover or logo has one when the owner's browser
// made its share copy at upload (media_asset_share_images, published as /media/<id>.jpg at SHARE_IMAGE_PIXELS); older
// photos have none and share their AVIF/WebP file. The bundled demo photos have JPEG twins
// (public/profile-assets/site/assets/*-share.jpg, made once with sharp), never loaded by the page.
const SITE_ASSETS = "/profile-assets/site/assets";
const coverTwin = { path: `${SITE_ASSETS}/morning-bun-cover-share.jpg`, width: 1200, height: 630 };
const logoTwin = { path: `${SITE_ASSETS}/logo-photo-share.jpg`, width: 600, height: 600 };
const BUNDLED_SHARE_TWINS: Readonly<Record<string, { path: string; width: number; height: number }>> = {
  [`${SITE_ASSETS}/morning-bun-cover.avif`]: coverTwin,
  [`${SITE_ASSETS}/logo-photo.avif`]: logoTwin,
  [`${SITE_ASSETS}/logo-photo-view.avif`]: logoTwin,
};

/** A JPEG share file for the cover, else for the logo (uploaded share copy or bundled twin); else the cover (a wide card),
 * the logo's larger file, the logo. */
function shareImage(model: ShareModel, origin: string): ShareImage | null {
  const candidates: Array<{ image: ProfileImage | undefined; path: (image: ProfileImage) => string; slot: keyof typeof PHOTO_SLOT_PIXELS; share: keyof typeof SHARE_IMAGE_PIXELS; large: boolean; owned: (image: ProfileImage) => boolean }> = [
    { image: model.cover, path: (image) => siteImageSrc(model.mediaBasePath, image), slot: "cover", share: "cover", large: true, owned: (image) => Boolean(image.mediaAssetId) },
    { image: model.logo, path: (image) => siteLargeImageSrc(model.mediaBasePath, image), slot: "logo-view", share: "logo", large: false, owned: (image) => Boolean(image.mediaLargeAssetId) },
    { image: model.logo, path: (image) => siteImageSrc(model.mediaBasePath, image), slot: "logo", share: "logo", large: false, owned: (image) => Boolean(image.mediaAssetId) },
  ];
  for (const candidate of candidates) {
    if (!hasFile(candidate.image)) continue;
    const shareId = candidate.image.mediaAssetId ? candidate.image.mediaShareAssetId : undefined;
    const shareUrl = shareId && absoluteImageUrl(`${model.mediaBasePath ?? "/media"}/${encodeURIComponent(shareId)}.jpg`, origin);
    if (shareUrl) return { url: shareUrl, alt: candidate.image.alt || model.businessName, large: candidate.large, type: "image/jpeg", ...SHARE_IMAGE_PIXELS[candidate.share] };
    if (candidate.owned(candidate.image)) continue;
    const twin = Object.hasOwn(BUNDLED_SHARE_TWINS, candidate.image.src) ? BUNDLED_SHARE_TWINS[candidate.image.src] : undefined;
    const url = twin && absoluteImageUrl(twin.path, origin);
    if (twin && url) return { url, alt: candidate.image.alt || model.businessName, large: candidate.large, type: "image/jpeg", width: twin.width, height: twin.height };
  }
  for (const candidate of candidates) {
    if (!hasFile(candidate.image)) continue;
    const path = candidate.path(candidate.image);
    const url = absoluteImageUrl(path, origin);
    if (!url) continue;
    const type = /\.webp$/i.test(path) ? "image/webp" : /\.avif$/i.test(path) ? "image/avif" : /\.png$/i.test(path) ? "image/png" : /\.jpe?g$/i.test(path) ? "image/jpeg" : undefined;
    // An uploaded file is cut to its slot's size (media-slots.ts); a bundled demo file's size is not known here.
    const size = candidate.owned(candidate.image) ? PHOTO_SLOT_PIXELS[candidate.slot] : undefined;
    return { url, alt: candidate.image.alt || model.businessName, large: candidate.large, ...(type ? { type } : {}), ...(size ? { width: size.width, height: size.height } : {}) };
  }
  return null;
}

/**
 * The head tags of a link preview. With pageUrl (the page's absolute https address) they add og:url and an absolute
 * og:image; without one (local previews, an environment with no public origin) only the text tags are written.
 */
export function siteShareMetaTags(model: ShareModel, pageUrl: string | null | undefined, text?: { title: string; description: string }): string[] {
  const name = model.businessName;
  const title = text?.title ?? name;
  const description = text?.description ?? shareDescription(model);
  const page = shareablePageUrl(pageUrl);
  const image = page ? shareImage(model, page.origin) : null;
  const tag = (attribute: "name" | "property", key: string, value: string) => `<meta ${attribute}="${key}" content="${escapeHtml(value)}">`;
  return [
    tag("name", "description", description),
    tag("property", "og:type", "website"),
    tag("property", "og:site_name", name),
    tag("property", "og:title", title),
    tag("property", "og:description", description),
    tag("property", "og:locale", model.language === "ar" ? "ar_AR" : "en_US"),
    ...(page ? [tag("property", "og:url", page.href), `<link rel="canonical" href="${escapeHtml(page.href)}">`] : []),
    ...(image ? [
      tag("property", "og:image", image.url),
      tag("property", "og:image:secure_url", image.url),
      ...(image.type ? [tag("property", "og:image:type", image.type)] : []),
      ...(image.width && image.height ? [tag("property", "og:image:width", String(image.width)), tag("property", "og:image:height", String(image.height))] : []),
      tag("property", "og:image:alt", image.alt),
    ] : []),
    tag("name", "twitter:card", image?.large ? "summary_large_image" : "summary"),
    tag("name", "twitter:title", title),
    tag("name", "twitter:description", description),
    ...(image ? [tag("name", "twitter:image", image.url), tag("name", "twitter:image:alt", image.alt)] : []),
  ];
}
