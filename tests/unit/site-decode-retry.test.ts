// decode.js asks again for a photo whose request failed (twice). On a phone that cannot show AVIF, a /media/ AVIF still on
// the page has no WebP twin (services.js's SitePhoto swapped the others before they loaded), so it fails to draw however
// often it comes: asking again only downloaded it 3 times (owner OK for decode.js 429 B, 2026-12-19). Runs the real
// decode.js with stand-in elements and timers that run at once. Excludes the first-screen decode on load.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const file = new URL("../../workers/phase1-foundation/public/profile-assets/site/decode.js", import.meta.url);

/** How many times an <img> with `src` is asked for again after its error, with the given SitePhoto (none: undefined). */
function retries(src: string, sitePhoto?: (url: string) => string) {
  class HTMLImageElement {
    attr = src;
    getAttribute() { return this.attr; }
    set src(value: string) { this.attr = value; asked.push(value); fire(this); }
  }
  const asked: string[] = [];
  let onError: (event: { target: unknown }) => void = () => {};
  const fire = (img: unknown) => onError({ target: img });
  const context = createContext({
    HTMLImageElement, WeakMap, setTimeout: (run: () => void) => run(),
    window: { addEventListener: () => {} },
    document: { addEventListener: (_: string, handler: typeof onError) => { onError = handler; }, querySelectorAll: () => [] },
  });
  context.self = sitePhoto ? { SitePhoto: sitePhoto } : {};
  runInContext(readFileSync(file, "utf8"), context);
  fire(new HTMLImageElement());
  return asked;
}

const noAvifPhone = (url: string) => (/^\/media\/[^?#]+\.avif$/.test(url) ? `${url.slice(0, -4)}webp` : url);

describe("decode.js asks again for a failed photo", () => {
  it("asks twice, at a new address, on a phone that shows AVIF and where SitePhoto is missing", () => {
    expect(retries("/media/x.avif", (url) => url)).toEqual(["/media/x.avif?retry=2", "/media/x.avif?retry=3"]);
    expect(retries("/media/x.avif")).toEqual(["/media/x.avif?retry=2", "/media/x.avif?retry=3"]);
  });

  it("does not ask again for an AVIF without a twin on a phone that cannot show AVIF, and still does for its other photos", () => {
    expect(retries("/media/old.avif", noAvifPhone)).toEqual([]);
    expect(retries("/media/x.webp", noAvifPhone)).toEqual(["/media/x.webp?retry=2", "/media/x.webp?retry=3"]);
  });
});
