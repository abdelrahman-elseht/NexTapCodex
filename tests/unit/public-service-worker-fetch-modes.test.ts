import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const publicFolder = new URL("../../workers/phase1-foundation/public/", import.meta.url);
const origin = "https://nextap.example";

/** Runs the real sw.js with a recording fetch and an in-memory cache, and returns the HTTP cache mode of each request. */
async function run(html: string, dispatch: (handlers: Record<string, (event: unknown) => void>) => Promise<void>) {
  const modes = new Map<string, string>();
  const stored = new Map<string, Response>();
  const handlers: Record<string, (event: unknown) => void> = {};
  const fetch = async (input: Request) => {
    const path = new URL(input.url).pathname;
    modes.set(path, input.cache);
    return new Response(path.startsWith("/b/") ? html : "x", { status: 200 });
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
    location: { origin }, navigator: { onLine: true, connection: { saveData: true } }, clients: { claim: async () => {} }, skipWaiting: async () => {} };
  context.importScripts = (path: string) => runInNewContext(readFileSync(new URL(`.${path}`, publicFolder), "utf8"), context);
  runInNewContext(readFileSync(new URL("./sw.js", publicFolder), "utf8"), context);
  await dispatch(handlers);
  return modes;
}

const page = `<html><head><link rel="stylesheet" href="/profile-assets/site/site.0123456789abcdef.css"></head>
<body data-catalog-reference="/catalogs/page-1/current.json"><img src="/media/media_a_${"b".repeat(64)}.avif"></body></html>`;

describe("public service worker HTTP cache use", () => {
  it("lets hashed files and photos come from the browser cache, and re-checks the catalog pointer", async () => {
    const modes = await run(page, async (handlers) => {
      let work: Promise<unknown> = Promise.resolve();
      handlers.message?.({ data: { type: "cache-current-profile" }, source: { url: `${origin}/b/demo` },
        waitUntil: (promise: Promise<unknown>) => { work = promise; } });
      await work;
    });
    // a first visit's warm-up (nothing saved, the worker did not answer the page): the browser's own copy of the page it
    // just loaded, so the page is not downloaded twice; page opens the worker answers ask with "no-cache"
    // (public-service-worker-saved-first.test.ts)
    expect(modes.get("/b/demo")).toBe("default");
    expect(modes.get("/profile-assets/site/site.0123456789abcdef.css")).toBe("default");
    // a photo the page has shown is saved from the browser's own copy only, never downloaded again (the others wait for the
    // page's own photos: public-service-worker-photo-wait.test.ts)
    for (const [path, mode] of modes) {
      if (path.startsWith("/media/")) expect(mode).toBe("only-if-cached");
      if (path.endsWith("/current.json")) expect(mode).toBe("no-store");
    }
  });

  it("fetches a missing hashed file through the browser cache, and the catalog pointer fresh", async () => {
    const modes = await run(page, async (handlers) => {
      for (const path of ["/profile-assets/site/shell.0123456789abcdef.js", "/catalogs/page-1/current.json"]) {
        let answer: Promise<Response> = Promise.resolve(new Response());
        handlers.fetch?.({ request: new Request(`${origin}${path}`), respondWith: (promise: Promise<Response>) => { answer = promise; } });
        await answer;
      }
    });
    expect(modes.get("/profile-assets/site/shell.0123456789abcdef.js")).toBe("default");
    expect(modes.get("/catalogs/page-1/current.json")).toBe("no-store");
  });
});
