type GalleryEntry = Readonly<Record<string, unknown>>;
type GallerySection = Readonly<Record<string, unknown>>;

export type GalleryImageRenderer = (
  mediaId: unknown,
  alt: unknown,
  loading: "eager" | "lazy",
) => string;

export class GalleryMediaUnresolvedError extends Error {
  readonly code = "gallery_media_unresolved" as const;

  constructor(readonly galleryEntryId: string) {
    super(`Gallery entry ${galleryEntryId || "(unknown)"} has no resolved owned-media reference.`);
    this.name = "GalleryMediaUnresolvedError";
  }
}

const GALLERY_CSS = `<style>.profile-gallery{display:flex;gap:12px;overflow-x:auto;-webkit-overflow-scrolling:touch;overscroll-behavior-inline:contain;scroll-padding-inline:16px;scroll-snap-type:x mandatory;padding:8px 2px 16px}.profile-gallery:focus-visible{outline:3px solid #126b5b;outline-offset:3px}.profile-gallery figure{flex:0 0 min(82vw,480px);margin:0;scroll-snap-align:start}.profile-gallery figcaption{padding-top:6px}</style>`;

/** Render a native-scrolling gallery; image URLs and reserved dimensions stay with the manifest-aware caller. */
export function renderGallerySection(
  section: GallerySection,
  language: "en" | "ar",
  renderImage: GalleryImageRenderer,
): string {
  if (section.kind !== "gallery") return "";
  const galleryItems = getEnabledItems(section);
  if (galleryItems.length === 0) return "";
  return `${GALLERY_CSS}<div class="profile-gallery" role="region" tabindex="0" aria-label="${galleryLabel(language)}">${renderFigures(galleryItems, renderImage)}</div>`;
}

function getEnabledItems(section: GallerySection): GalleryEntry[] {
  if (!isRecord(section.content) || !Array.isArray(section.content.items)) return [];
  return section.content.items.filter(isEnabledEntry);
}

function renderFigures(items: readonly GalleryEntry[], renderImage: GalleryImageRenderer): string {
  return items.map((entry) => {
    const mediaId = getMediaId(entry);
    const image = renderImage(mediaId, entry.alt, "lazy");
    if (!image) throw new GalleryMediaUnresolvedError(typeof entry.id === "string" ? entry.id : "");
    const caption = typeof entry.label === "string" && entry.label.trim()
      ? `<figcaption>${escapeHtml(entry.label.trim())}</figcaption>`
      : "";
    return `<figure>${image}${caption}</figure>`;
  }).join("");
}

function getMediaId(entry: GalleryEntry): unknown {
  return typeof entry.mediaId === "string" && entry.mediaId ? entry.mediaId : entry.imageMediaId;
}

function isEnabledEntry(value: unknown): value is GalleryEntry {
  return isRecord(value) && value.enabled !== false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function galleryLabel(language: "en" | "ar"): string {
  return language === "ar" ? "معرض الصور" : "Photo gallery";
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character]!);
}
