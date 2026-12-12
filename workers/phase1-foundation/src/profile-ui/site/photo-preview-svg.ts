// Owns the soft look of a photo's blurred preview: the stored tiny WebP data URI wrapped in a blurred SVG (the Next.js
// blurDataURL technique) and url-encoded for a CSS background-image. Pure string work with no imports, so the same function body
// can be copied into a customer-page script (catalog.js builds card photos client-side). Excludes validation (domain/media-preview.ts).
// The viewBox is 40 units per source pixel of a 16 px preview and the SVG stretches to the photo box (.pv in site.css is 100% 100%);
// the Gaussian blur is STD units (about one source pixel), and the alpha table keeps the edges opaque.
export const PREVIEW_BLUR_STD = 40;

/** The CSS value for background-image: url('data:image/svg+xml;...') around the stored preview data URI. */
export function previewBackground(preview: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" preserveAspectRatio="none"><filter id="b" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${PREVIEW_BLUR_STD}"/><feComponentTransfer><feFuncA type="discrete" tableValues="1 1"/></feComponentTransfer></filter><image width="100%" height="100%" preserveAspectRatio="none" filter="url(#b)" href="${preview}"/></svg>`;
  return `url('data:image/svg+xml;charset=utf-8,${svg.replace(/%/g, "%25").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/"/g, "%22").replace(/#/g, "%23")}')`;
}

/** previewBackground split around the preview, [before, after]: before + preview + after is previewBackground(preview) for any
 * valid preview (its characters are none that the encoding changes). Sent once in the page data (SiteData.previewFrame), so
 * catalog.js paints card previews with the same look without its own copy of the SVG. */
export function previewFrame(): [string, string] {
  const [before = "", after = ""] = previewBackground("@").split("@");
  return [before, after];
}
