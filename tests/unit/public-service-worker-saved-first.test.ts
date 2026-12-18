// Owner goal 2026-12-18, "instant repeat visit": the real sw.js runs with an in-memory Cache API and a scripted network.
// A page with a fresh saved copy answers from it at once and is fetched again in the background ("no-cache", so the CDN
// answers 304 when nothing changed) for the next visit; a first visit waits for the network as before, with no time limit;
// the page is downloaded once per visit; one café's copy never answers another's address; a new worker drops what its
// routing no longer keeps; offline, the saved copy still answers with its note. Excludes a real browser's HTTP cache (the
// 304 itself) and the page side (tests/unit/site-menu-refresh.test.ts covers the menu-refresh.js load on a saved copy).
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { currentSwVersion, expectedSwVersion } from "../../scripts/stamp-sw-version.mjs";

const publicFolder = new URL("../../workers/phase1-foundation/public/", import.meta.url);
const origin = "https://nextap.example";
const DAY = 24 * 60 * 60 * 1000;
const page = (title: string, css = "site.0123456789abcdef.css") =>
  `<!doctype html><html lang="en"><head><link rel="stylesheet" href="/profile-assets/site/${css}"></head><body><h1>${title}</h1></body></html>`;

type Server = (path: string) => Promise<Response> | Response;
interface Sent { path: string; cache: string }

function worker(server: Server, options: { online?: boolean; now?: () => number } = {}) {
  const sent: Sent[] = [];
  const caches = new Map<string, Map<string, Response>>();
  const puts: string[] = [];
  const handlers: Record<string, (event: unknown) => void> = {};
  const background: Promise<unknown>[] = [];
  const navigatorStub = { onLine: options.online ?? true, connection: { saveData: true } };
  const cacheFor = (name: string) => {
    if (!caches.has(name)) caches.set(name, new Map());
    const stored = caches.get(name)!;
    const key = (request: Request) => new URL(request.url).href.replace(/#.*$/, "");   // the Cache API ignores the fragment
    return {
      match: async (request: Request) => stored.get(key(request))?.clone(),
      put: async (request: Request, response: Response) => { puts.push(new URL(key(request)).pathname); stored.set(key(request), response); },
      keys: async () => [...stored.keys()].map((url) => new Request(url)),
      delete: async (request: Request) => stored.delete(key(request)),
    };
  };
  const context: Record<string, unknown> = {
    Request, Response, Headers, URL, setTimeout: (done: () => void) => done(), console,
    fetch: async (input: Request) => {
      const path = new URL(input.url).pathname;
      sent.push({ path, cache: input.cache });
      return server(path);
    },
    caches: { open: async (name: string) => cacheFor(name), keys: async () => [...caches.keys()], delete: async (name: string) => caches.delete(name) },
    Date: options.now ? Object.assign(Object.create(Date), { now: options.now }) : Date,
  };
  context.self = { ...context, addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; },
    location: { origin }, navigator: navigatorStub, clients: { claim: async () => {} }, skipWaiting: async () => {} };
  context.importScripts = (path: string) => runInNewContext(readFileSync(new URL(`.${path}`, publicFolder), "utf8"), context);
  runInNewContext(readFileSync(new URL("./sw.js", publicFolder), "utf8"), context);
  const event = (extra: Record<string, unknown>) => ({ ...extra, waitUntil: (work: Promise<unknown>) => { background.push(work); } });
  const settle = async () => { while (background.length) await background.shift(); };
  return {
    sent, puts, caches, navigator: navigatorStub, settle,
    saved: (name = "nextap-public-v1") => [...(caches.get(name)?.keys() ?? [])].map((url) => new URL(url).pathname),
    async seed(path: string, html: string, fetchedAt = Date.now(), name = "nextap-public-v1") {
      const headers = { "content-type": "text/html", "x-profile-fetched-at": String(fetchedAt) };
      await cacheFor(name).put(new Request(`${origin}${path}`), new Response(html, { headers }));
      puts.length = 0;
    },
    /** A page open (mode "navigate"), or the page's own script reading it (navigate false). */
    open(path: string, navigate = true, cache: RequestCache = "default"): Promise<Response> {
      const request = new Request(`${origin}${path}`, { cache });
      if (navigate) Object.defineProperty(request, "mode", { value: "navigate" });
      let answer: Promise<Response> = Promise.resolve(Response.error());
      handlers.fetch?.(event({ request, respondWith: (work: Promise<Response>) => { answer = work; } }));
      return answer;
    },
    /** sw-register.js's warm-up message from the open page. */
    async keep(path: string) {
      handlers.message?.(event({ data: { type: "cache-current-profile" }, source: { url: `${origin}${path}` } }));
      await settle();
    },
    async activate() {
      handlers.activate?.(event({}));
      await settle();
    },
  };
}

const html = (body: string) => new Response(body, { status: 200, headers: { "content-type": "text/html" } });
const pagesSent = (sent: Sent[]) => sent.filter((item) => item.path.startsWith("/b/"));

describe("saved copy first (instant repeat visit)", () => {
  it("answers a page open from the saved copy at once, before the network answers, and marks it for menu-refresh.js", async () => {
    let release: (response: Response) => void = () => {};
    const sw = worker((path) => path.startsWith("/b/") ? new Promise<Response>((resolve) => { release = resolve; }) : html("x"));
    await sw.seed("/b/cafe", page("Saved"));
    const answer = await sw.open("/b/cafe");   // resolves although the network has not answered
    const text = await answer.text();
    expect(text).toContain("<h1>Saved</h1>");
    expect(text).toContain("<html data-saved-copy lang=\"en\">");
    expect(text).not.toContain("offline");
    // the background check asks the CDN with the browser's validators ("no-cache": a 304 when unchanged), never no-store
    expect(pagesSent(sw.sent)).toEqual([{ path: "/b/cafe", cache: "no-cache" }]);
    release(html(page("Saved")));
    await sw.settle();
  });

  it("does not write the cache again when the background check finds the same page (a 304 from the CDN)", async () => {
    const sw = worker((path) => html(path.startsWith("/b/") ? page("Same") : "x"));
    await sw.seed("/b/cafe", page("Same"), Date.now() - 60_000);
    await sw.open("/b/cafe");
    await sw.settle();
    expect(sw.puts).toEqual([]);
    // a copy saved more than a day ago is written again, so its seven-day life starts over
    const old = worker((path) => html(path.startsWith("/b/") ? page("Same") : "x"));
    await old.seed("/b/cafe", page("Same"), Date.now() - 2 * DAY);
    await old.open("/b/cafe");
    await old.settle();
    expect(old.puts).toEqual(["/b/cafe"]);
  });

  it("keeps a changed page for the next visit, warms its new files, and fetches the page once for the visit", async () => {
    const sw = worker((path) => html(path.startsWith("/b/") ? page("New", "site.fedcba9876543210.css") : "x"));
    await sw.seed("/b/cafe", page("Old"));
    const first = await (await sw.open("/b/cafe")).text();
    expect(first).toContain("<h1>Old</h1>");
    expect(first).not.toContain("offline");
    await sw.keep("/b/cafe");   // sw-register.js's message: it reuses the background download
    expect(pagesSent(sw.sent)).toHaveLength(1);
    expect(sw.sent.map((item) => item.path)).toContain("/profile-assets/site/site.fedcba9876543210.css");
    expect(await (await sw.open("/b/cafe")).text()).toContain("<h1>New</h1>");
  });

  it("a first visit (no saved copy) waits for the network with no time limit, is not marked, and downloads the page once", async () => {
    let release: (response: Response) => void = () => {};
    const sw = worker((path) => path.startsWith("/b/") ? new Promise<Response>((resolve) => { release = resolve; }) : html("x"));
    const answer = sw.open("/b/cafe");
    let settled = false;
    void answer.then(() => { settled = true; });
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);   // a slow line is not an offline one: no 3-second abort
    release(html(page("Fresh")));
    const text = await (await answer).text();
    expect(text).toContain("<h1>Fresh</h1>");
    expect(text).not.toContain("data-saved-copy");
    expect(text).not.toContain("offline");
    await sw.keep("/b/cafe");
    expect(pagesSent(sw.sent)).toEqual([{ path: "/b/cafe", cache: "no-cache" }]);
    expect(sw.saved()).toContain("/b/cafe");
  });

  it("the page's own read (menu-refresh.js) goes to the network, not to the saved copy", async () => {
    const sw = worker((path) => html(path.startsWith("/b/") ? page("Network") : "x"));
    await sw.seed("/b/cafe", page("Saved"));
    expect(await (await sw.open("/b/cafe", false)).text()).toContain("<h1>Network</h1>");
    await sw.settle();
  });

  it("a reload (pull to refresh) waits for the network instead of the saved copy", async () => {
    const sw = worker((path) => html(path.startsWith("/b/") ? page("Network") : "x"));
    await sw.seed("/b/cafe", page("Saved"));
    expect(await (await sw.open("/b/cafe", true, "no-cache")).text()).toContain("<h1>Network</h1>");
    expect(await (await sw.open("/b/cafe", true, "reload")).text()).toContain("<h1>Network</h1>");
    await sw.settle();
  });

  it("never answers one café's address with another café's saved copy", async () => {
    const sw = worker((path) => html(page(`Network ${path}`)));
    await sw.seed("/b/cafe", page("Cafe"));
    expect(await (await sw.open("/b/other")).text()).toContain("Network /b/other");
    await sw.settle();
    const offline = worker(() => { throw new TypeError("offline"); }, { online: false });
    await offline.seed("/b/cafe", page("Cafe"));
    await expect(offline.open("/b/other")).rejects.toThrow("offline");
  });

  it("offline, the saved copy answers with the offline note; online with a dropped request, too", async () => {
    const off = worker(() => { throw new TypeError("offline"); }, { online: false });
    await off.seed("/b/cafe", page("Saved"));
    const text = await (await off.open("/b/cafe")).text();
    expect(text).toContain("<h1>Saved</h1>");
    expect(text).toContain("You're offline");
    expect(text).not.toContain("data-saved-copy");
    const dropped = worker(() => { throw new TypeError("dropped"); });
    await dropped.seed("/b/cafe", page("Saved"));
    expect(await (await dropped.open("/b/cafe", false)).text()).toContain("You're offline");
  });

  it("a page saved more than seven days ago is not shown: the visit waits for the network", async () => {
    const sw = worker((path) => html(path.startsWith("/b/") ? page("Fresh") : "x"));
    await sw.seed("/b/cafe", page("Stale"), Date.now() - 8 * DAY);
    expect(await (await sw.open("/b/cafe")).text()).toContain("<h1>Fresh</h1>");
    await sw.settle();
  });

  it("a taken-down page (404) found by the background check removes the café's saved files", async () => {
    const sw = worker((path) => path.startsWith("/b/") ? new Response("gone", { status: 404 }) : html("x"));
    await sw.seed("/b/cafe", page("Saved"));
    await sw.seed("/b/cafe/en", page("Saved en"));
    await sw.open("/b/cafe");
    await sw.settle();
    expect(sw.saved()).toEqual([]);
  });

  it("keeps the free-item page without its card token, and template fonts", async () => {
    const sw = worker((path) => html(path.startsWith("/b/") ? page("Free") : "font"));
    await (await sw.open("/b/cafe/free#t=secret-token")).text();
    await sw.open("/profile-assets/fonts/templates/neon-latin.bd7c4e848600c175.woff2", false);
    await sw.settle();
    expect(sw.saved()).toEqual(["/b/cafe/free", "/profile-assets/fonts/templates/neon-latin.bd7c4e848600c175.woff2"]);
    expect([...sw.caches.get("nextap-public-v1")!.keys()].join()).not.toContain("secret-token");
  });
});

describe("service worker updates", () => {
  it("a new worker deletes other caches and drops saved entries its routing no longer keeps, keeping saved pages", async () => {
    const sw = worker(() => html("x"));
    await sw.seed("/b/cafe", page("Saved"));
    await sw.seed("/profile-assets/retired.js", "old");
    await sw.seed("/b/cafe", page("Older"), Date.now(), "nextap-public-v0");
    await sw.activate();
    expect([...sw.caches.keys()]).toEqual(["nextap-public-v1"]);
    expect(sw.saved()).toEqual(["/b/cafe"]);
  });

  it("sw.js carries the content hash of itself and its routing script, so a deploy that changes either reaches phones", () => {
    expect(currentSwVersion()).toBe(expectedSwVersion());
    const sw = readFileSync(new URL("./sw.js", publicFolder), "utf8");
    const routing = readFileSync(new URL("./profile-assets/profile-sw-routing.js", publicFolder), "utf8");
    expect(expectedSwVersion(sw, `${routing}\n// changed`)).not.toBe(expectedSwVersion(sw, routing));
  });
});
