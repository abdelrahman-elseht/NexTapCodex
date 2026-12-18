// Owner question 2026-12-18: does a phone that cannot show AVIF still download AVIF files? The page itself loads the WebP
// twin (site-webp-twins.test.ts), but the service worker also saves the page's photos for offline use. It used to save
// every photo under its AVIF name (menu and item-window photos from the site data, the logo's larger file, preloads) and
// the WebP img of every <picture>, so a phone without AVIF downloaded AVIF files it never shows, and a phone with AVIF
// downloaded WebP files it never shows. Now the page says which phone it is (services.js "photos-webp", before
// sw-register.js's warm-up message) and the worker saves only that format. The real sw.js runs with an in-memory Cache API
// and a scripted network. Excludes a real browser's own requests (tests/perf-3g wire counts).
import { readFileSync } from "node:fs";
import { createContext, runInContext, runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const publicFolder = new URL("../../workers/phase1-foundation/public/", import.meta.url);
const origin = "https://nextap.example";

interface Routing {
  catalogWarmupPaths(html: string, pageUrl: string): string[];
  photoFormat(urls: string[], webp: boolean): string[];
}
const routingContext = createContext({ URL });
runInContext(readFileSync(new URL("./profile-assets/profile-sw-routing.js", publicFolder), "utf8"), routingContext);
const routing = (routingContext as { profileSwRouting: Routing }).profileSwRouting;

/** A published page as the renderer writes it: a twinned cover in <picture>, its typed AVIF preload, the logo's larger file
 *  (data-md-src), a photo published before twins (plain AVIF img), a WebP-only photo, and a menu photo in the site data. */
const pageHtml = `<!doctype html><html lang="en"><head>
<link rel="preload" href="/media/cover.avif" as="image" type="image/avif" fetchpriority="high">
<link rel="stylesheet" href="/profile-assets/site/site.0123456789abcdef.css"></head><body>
<picture><source type="image/avif" srcset="/media/cover.avif"><img src="/media/cover.webp" alt=""></picture>
<img class="logo-view-large" data-md-src="/media/logo-view.avif" alt="">
<img src="/media/old.avif" alt=""><img src="/media/flat.webp" alt="">
<script type="application/json" id="nextap-site-data">${JSON.stringify({ media: {}, catalog: { products: [{ imageAssetId: "menu-1" }] } })}</script>
</body></html>`;

function worker() {
  const sent: string[] = [];
  const stored = new Map<string, Response>();
  const handlers: Record<string, (event: unknown) => void> = {};
  const background: Promise<unknown>[] = [];
  const cache = {
    match: async (request: Request) => stored.get(request.url)?.clone(),
    put: async (request: Request, response: Response) => { stored.set(request.url, response); },
    keys: async () => [...stored.keys()].map((url) => new Request(url)),
    delete: async (request: Request) => stored.delete(request.url),
  };
  const context: Record<string, unknown> = {
    Request, Response, Headers, URL, setTimeout: (done: () => void) => done(), console,
    fetch: async (input: Request) => {
      const path = new URL(input.url).pathname;
      if (input.cache === "only-if-cached") return new Response("", { status: 504 });   // the page has loaded none of them here
      sent.push(path);
      if (path.startsWith("/b/")) return new Response(pageHtml, { headers: { "content-type": "text/html" } });
      // a photo published before twins has no WebP file
      return new Response("x", { status: path === "/media/old.webp" ? 404 : 200 });
    },
    caches: { open: async () => cache, keys: async () => ["nextap-public-v1"], delete: async () => true },
  };
  context.self = { ...context, addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; },
    location: { origin }, navigator: { onLine: true, connection: { saveData: false } }, clients: { claim: async () => {} }, skipWaiting: async () => {} };
  context.importScripts = (path: string) => runInNewContext(readFileSync(new URL(`.${path}`, publicFolder), "utf8"), context);
  runInNewContext(readFileSync(new URL("./sw.js", publicFolder), "utf8"), context);
  const event = (extra: Record<string, unknown>) => ({ ...extra, waitUntil: (work: Promise<unknown>) => { background.push(work); } });
  const source = { id: "client-1", url: `${origin}/b/cafe` };
  return {
    sent,
    photosSent: () => sent.filter((path) => path.startsWith("/media/")).sort(),
    /** services.js on a phone that cannot show AVIF, then sw-register.js's warm-up message, from the same page. */
    async open(webpPhone: boolean) {
      if (webpPhone) handlers.message?.(event({ data: { type: "photos-webp" }, source }));
      handlers.message?.(event({ data: { type: "cache-current-profile" }, source }));
      while (background.length) await background.shift();
    },
  };
}

describe("service worker saves only the photo format the phone shows", () => {
  it("lists a twinned photo's AVIF source with its WebP img, so both names are seen", () => {
    const paths = routing.catalogWarmupPaths(pageHtml, `${origin}/b/cafe`).map((url) => new URL(url).pathname);
    expect(paths).toEqual(expect.arrayContaining(["/media/cover.avif", "/media/cover.webp", "/media/logo-view.avif", "/media/old.avif", "/media/flat.webp"]));
  });

  it("keeps the AVIF of a twinned pair on a phone that shows AVIF, and the WebP name of every /media/ photo on one that cannot", () => {
    const urls = ["/media/a.avif", "/media/a.webp", "/media/b.avif", "/media/c.webp", "/profile-assets/site/x.css", "/media/a.avif"].map((path) => `${origin}${path}`);
    const paths = (webp: boolean) => routing.photoFormat(urls, webp).map((url) => new URL(url).pathname);
    expect(paths(false)).toEqual(["/media/a.avif", "/media/b.avif", "/media/c.webp", "/profile-assets/site/x.css"]);
    expect(paths(true)).toEqual(["/media/a.webp", "/media/b.webp", "/media/c.webp", "/profile-assets/site/x.css"]);
  });

  it("downloads no AVIF file for a phone that cannot show AVIF", async () => {
    const sw = worker();
    await sw.open(true);
    expect(sw.photosSent()).toEqual(["/media/cover.webp", "/media/flat.webp", "/media/logo-view.webp", "/media/menu-1.webp", "/media/old.webp"]);
    expect(sw.photosSent().filter((path) => path.endsWith(".avif"))).toEqual([]);
  });

  it("downloads no WebP twin for a phone that shows AVIF (and a phone that never said is one)", async () => {
    const sw = worker();
    await sw.open(false);
    expect(sw.photosSent()).toEqual(["/media/cover.avif", "/media/flat.webp", "/media/logo-view.avif", "/media/menu-1.avif", "/media/old.avif"]);
  });

  it("forgets the phone's answer once used, so a later warm-up from another page is not taken for it", async () => {
    const sw = worker();
    await sw.open(true);
    sw.sent.length = 0;
    await sw.open(false);
    // the second page never said "photos-webp": it is saved as a phone that shows AVIF (the files saved before stay)
    expect(sw.photosSent()).toEqual(["/media/cover.avif", "/media/logo-view.avif", "/media/menu-1.avif", "/media/old.avif"]);
  });
});
