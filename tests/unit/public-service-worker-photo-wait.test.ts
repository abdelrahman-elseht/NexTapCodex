// The service worker saves the page's photos for offline use, but on a first visit over 3G that shared the slow line with
// the photos the visitor needs first (Dec 18 review: its saving began at 19 s, beside the catalog's photos, and ran to 29 s;
// the intro ended at 25 s). Now a photo the page has already shown is saved from the browser's own cache with no download,
// and every other photo waits until catalog.js says the page's own photos are in ("page-photos-done"), or 60 s at most.
// The real sw.js runs with an in-memory Cache API, a scripted network and timers this test runs by hand. Excludes a real
// browser's own requests (tests/perf-3g wire counts) and catalog.js's message (its load queue needs a real page).
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const publicFolder = new URL("../../workers/phase1-foundation/public/", import.meta.url);
const origin = "https://nextap.example";

/** A page with a shown cover (in the browser's cache), a gallery extra in its template (not loaded yet) and, unless
 *  `menu` is false, one menu photo in the site data. */
const pageHtml = (menu = true) => `<!doctype html><html lang="en"><head>
<link rel="stylesheet" href="/profile-assets/site/site.0123456789abcdef.css"></head><body>
<img src="/media/cover.avif" alt=""><template><img src="/media/extra.avif" alt=""></template>
<script type="application/json" id="nextap-site-data">${JSON.stringify({ media: {}, catalog: { products: menu ? [{ imageAssetId: "menu-1" }] : [] } })}</script>
</body></html>`;

function worker(menu = true) {
  const downloads: string[] = [], fromBrowser: string[] = [];
  const stored = new Map<string, Response>();
  const handlers: Record<string, (event: unknown) => void> = {};
  const background: Promise<unknown>[] = [];
  const timers: Array<{ ms: number; run: () => void }> = [];
  const cache = {
    match: async (request: Request) => stored.get(request.url)?.clone(),
    put: async (request: Request, response: Response) => { stored.set(request.url, response); },
    keys: async () => [...stored.keys()].map((url) => new Request(url)),
    delete: async (request: Request) => stored.delete(request.url),
  };
  const context: Record<string, unknown> = {
    Request, Response, Headers, URL, console,
    setTimeout: (run: () => void, ms: number) => { timers.push({ run, ms }); },
    fetch: async (input: Request) => {
      const path = new URL(input.url).pathname;
      if (input.cache === "only-if-cached") {   // the browser's own cache holds only what the page has loaded: the cover
        if (path !== "/media/cover.avif") return new Response("", { status: 504 });
        fromBrowser.push(path);
        return new Response("x");
      }
      downloads.push(path);
      return path.startsWith("/b/") ? new Response(pageHtml(menu), { headers: { "content-type": "text/html" } }) : new Response("x");
    },
    caches: { open: async () => cache, keys: async () => ["nextap-public-v1"], delete: async () => true },
  };
  context.self = { ...context, addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; },
    location: { origin }, navigator: { onLine: true, connection: { saveData: false } }, clients: { claim: async () => {} }, skipWaiting: async () => {} };
  context.importScripts = (path: string) => runInNewContext(readFileSync(new URL(`.${path}`, publicFolder), "utf8"), context);
  runInNewContext(readFileSync(new URL("./sw.js", publicFolder), "utf8"), context);
  const source = { id: "client-1", url: `${origin}/b/cafe` };
  const send = (type: string) => handlers.message?.({ data: { type }, source, waitUntil: (work: Promise<unknown>) => { background.push(work); } });
  const settle = async () => { for (let i = 0; i < 50; i += 1) await new Promise((go) => setImmediate(go)); };
  return {
    downloads: () => downloads.filter((path) => path.startsWith("/media/")).sort(),
    fromBrowser,
    send,
    settle,
    /** runs the timers set for exactly `ms` (the 60 s cap, the 8 s delay) and keeps the others */
    async runTimers(ms: number) {
      await settle();
      const due = timers.filter((t) => t.ms === ms);
      expect(due.length).toBeGreaterThan(0);
      due.forEach((t) => { timers.splice(timers.indexOf(t), 1); t.run(); });
      await settle();
    },
    async finish() { await settle(); timers.splice(0).forEach((t) => t.run()); while (background.length) await background.shift(); },
  };
}

describe("service worker saves the other photos after the page's own", () => {
  it("saves a photo the page has shown from the browser's cache, and downloads nothing else before the page is done", async () => {
    const sw = worker();
    sw.send("cache-current-profile");
    await sw.settle();
    expect(sw.fromBrowser).toEqual(["/media/cover.avif"]);
    expect(sw.downloads()).toEqual([]);   // the gallery extra and the menu photo wait
    sw.send("page-photos-done");
    await sw.settle();
    expect(sw.downloads()).toEqual(["/media/extra.avif", "/media/menu-1.avif"]);
    await sw.finish();
  });

  it("remembers a page that was done before the worker asked", async () => {
    const sw = worker();
    sw.send("page-photos-done");
    sw.send("cache-current-profile");
    await sw.settle();
    expect(sw.downloads()).toEqual(["/media/extra.avif", "/media/menu-1.avif"]);
    await sw.finish();
  });

  it("saves them after 60 s when the page never says it is done", async () => {
    const sw = worker();
    sw.send("cache-current-profile");
    await sw.settle();
    expect(sw.downloads()).toEqual([]);   // no 8 s delay here: that is for a page without a menu only
    await sw.runTimers(60000);
    expect(sw.downloads()).toEqual(["/media/extra.avif", "/media/menu-1.avif"]);
    await sw.finish();
  });

  it("keeps the 8 s delay on a page without a menu", async () => {
    const sw = worker(false);
    sw.send("cache-current-profile");
    await sw.settle();
    expect(sw.downloads()).toEqual([]);
    await sw.runTimers(8000);
    expect(sw.downloads()).toEqual(["/media/extra.avif"]);
    await sw.finish();
  });
});
