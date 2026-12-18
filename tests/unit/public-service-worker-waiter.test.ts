// Job 7 product call 9 (Dec 16): the waiter page opens with no connection. The real sw.js runs with an in-memory cache:
// the page's sw-register.js asks it to keep the waiter page, which saves the page and the scripts it lists, and no menu
// photos or guest-page files; with the connection gone, the saved page answers. Excludes a real phone's browser.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const publicFolder = new URL("../../workers/phase1-foundation/public/", import.meta.url);
const origin = "https://nextap.example";
const waiterHtml = `<!doctype html><html lang="en"><body><h1>Table orders</h1>
<script type="application/json" id="nextap-site-data">{"catalog":{"products":[{"imageAssetId":"latte"}]}}</script>
<script src="/profile-assets/site/catalog-data.0123456789abcdef.js" defer></script>
<script src="/profile-assets/site/sw-register.js" defer></script>
<script src="/profile-assets/site/assets/vendor/gold-qr-swarm.js" defer></script>
<script src="/profile-assets/waiter.js" defer></script></body></html>`;

// The same page as written since cache audit M4: its shared scripts at their hashed names (the hashed waiter.js names the
// hashed QR reader worker it starts).
const hashedWaiterHtml = `<!doctype html><html lang="en"><body><h1>Table orders</h1>
<script type="application/json" id="nextap-site-data">{"catalog":{"products":[{"imageAssetId":"latte"}]}}</script>
<script src="/profile-assets/site/catalog-data.0123456789abcdef.js" defer></script>
<script src="/profile-assets/site/assets/vendor/gold-qr-swarm.0123456789abcdef.js" defer></script>
<script src="/profile-assets/waiter.0123456789abcdef.js" defer></script></body></html>`;

function worker(page = waiterHtml) {
  const fetched: string[] = [];
  const stored = new Map<string, Response>();
  const handlers: Record<string, (event: unknown) => void> = {};
  let offline = false;
  const fetch = async (input: Request) => {
    const path = new URL(input.url).pathname;
    if (offline) throw new TypeError("offline");
    fetched.push(path);
    return new Response(path.endsWith("/waiter") ? page : "x", { status: 200, headers: { "content-type": "text/html" } });
  };
  const cache = {
    match: async (request: Request) => stored.get(request.url)?.clone(),
    put: async (request: Request, response: Response) => { stored.set(request.url, response); },
    keys: async () => [...stored.keys()].map((url) => new Request(url)),
    delete: async (request: Request) => stored.delete(request.url),
  };
  const context: Record<string, unknown> = {
    Request, Response, Headers, URL, AbortController, setTimeout: (done: () => void) => done(), clearTimeout, console,
    fetch, caches: { open: async () => cache, keys: async () => [], delete: async () => true },
  };
  context.self = { ...context, addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; },
    location: { origin }, navigator: { onLine: true, connection: { saveData: false } }, clients: { claim: async () => {} }, skipWaiting: async () => {} };
  context.importScripts = (path: string) => runInNewContext(readFileSync(new URL(`.${path}`, publicFolder), "utf8"), context);
  runInNewContext(readFileSync(new URL("./sw.js", publicFolder), "utf8"), context);
  const keep = async (path: string) => {
    let work: Promise<unknown> = Promise.resolve();
    handlers.message?.({ data: { type: "cache-current-profile" }, source: { url: `${origin}${path}` }, waitUntil: (p: Promise<unknown>) => { work = p; } });
    await work;
  };
  const open = async (path: string) => {
    let answer: Promise<Response> = Promise.resolve(Response.error());
    handlers.fetch?.({ request: new Request(`${origin}${path}`), respondWith: (p: Promise<Response>) => { answer = p; } });
    return answer;
  };
  return { fetched, stored, keep, open, goOffline: () => { offline = true; } };
}

describe("waiter page offline", () => {
  it("keeps the waiter page and its scripts, and no menu photos or guest-page files", async () => {
    const sw = worker();
    await sw.keep("/b/demo/waiter");
    expect([...sw.stored.keys()].map((url) => new URL(url).pathname).sort()).toEqual([
      "/b/demo/waiter", "/profile-assets/site/assets/vendor/gold-qr-swarm.js",
      "/profile-assets/site/catalog-data.0123456789abcdef.js", "/profile-assets/site/sw-register.js", "/profile-assets/waiter.js",
    ]);
    expect(sw.fetched.some((path) => path.startsWith("/media/") || path.endsWith("/cart.js"))).toBe(false);
  });

  it("answers the saved page and waiter.js once the connection is gone", async () => {
    const sw = worker();
    await sw.keep("/b/demo/waiter");
    sw.goOffline();
    const page = await sw.open("/b/demo/waiter");
    expect(page.status).toBe(200);
    const text = await page.text();
    expect(text).toContain("<h1>Table orders</h1>");
    expect(text).toContain("You're offline");
    expect(await (await sw.open("/profile-assets/waiter.js")).text()).toBe("x");
  });

  it("the café's own page still saves its guest-page files (no asset map) as before", async () => {
    const sw = worker();
    await sw.keep("/b/demo");
    expect(sw.fetched).toContain("/profile-assets/site/cart.js");
  });

  it("a repeat visit fetches none of the hashed shared scripts, the QR reader worker included (cache audit M4)", async () => {
    const sw = worker(hashedWaiterHtml);
    const scripts = ["/profile-assets/site/assets/vendor/gold-qr-swarm.0123456789abcdef.js", "/profile-assets/waiter.0123456789abcdef.js"];
    const readerWorker = "/profile-assets/site/assets/vendor/qr-reader-worker.0123456789abcdef.js";
    // first visit: the page's warm-up saves its scripts; the first Scan starts the reader worker
    await sw.keep("/b/demo/waiter");
    await sw.open(readerWorker);
    expect(sw.fetched).toEqual(expect.arrayContaining([...scripts, readerWorker]));
    // repeat visit: the page loads its scripts, Scan starts the worker, the warm-up runs again; none reaches the network
    sw.fetched.length = 0;
    for (const path of [...scripts, readerWorker]) expect(await (await sw.open(path)).text(), path).toBe("x");
    await sw.keep("/b/demo/waiter");
    expect(sw.fetched.filter((path) => path.startsWith("/profile-assets/"))).toEqual([]);
  });
});
