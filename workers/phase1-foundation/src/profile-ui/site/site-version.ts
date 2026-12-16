// Owns the menu version of a published guest page: the short token embedded in its site data (`v`) and the same token read
// back out of the page's HTML. The static host writes it to the page's `/v` file (domain/public-static-version.ts), and the
// page's lazy menu-refresh.js compares the two to learn the menu changed without loading the page again.
// Excludes writing the file, purging, and rendering (render-site-page.ts adds the token to the data block).
//
// Map: siteDataVersion, pageVersionOf.

/** A 14-hex-character token from the data block's JSON (cyrb53: 53 bits, so two different menus almost never share one).
 *  Same data in, same token out: republishing an unchanged page keeps its version and no guest refetches anything. */
export function siteDataVersion(json: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < json.length; i += 1) {
    const code = json.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

const DATA_BLOCK = /<script type="application\/json" id="nextap-site-data">([\s\S]*?)<\/script>/;
const TOKEN_AT_END = /,"v":"([0-9a-f]{14})"\}$/;

/** The menu version a page's HTML carries, or null for a page without one (a preview, a demo, a page from before this). */
export function pageVersionOf(html: string): string | null {
  const block = DATA_BLOCK.exec(html)?.[1];
  return block ? TOKEN_AT_END.exec(block)?.[1] ?? null : null;
}
