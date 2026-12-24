import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import type { OutputBundle } from "rollup";
import { PRECACHE_MARKER, precacheFiles, withPrecache } from "../../apps/owner/precache-plugin";
import { watchOwnerAppUpdates, UPDATE_MESSAGE } from "../../apps/owner/app-update";

const origin = "https://owner.nextap.example";
const swSource = readFileSync(new URL("../../apps/owner/public/pager-sw.js", import.meta.url), "utf8");
const files = ["/assets/index-AAAAAAAA.js", "/assets/index-BBBBBBBB.css", "/assets/overview-CCCCCCCC.js"];

type Handler = (event: Record<string, unknown>) => void;

/** Runs pager-sw.js with in-memory caches, a recording fetch and a fake registration; returns the pieces a test inspects. */
function loadWorker(source: string, options: { failing?: string[] } = {}) {
  const handlers: Record<string, Handler> = {};
  const stores = new Map<string, Map<string, Response>>();
  const fetched: string[] = [];
  const notifications: Array<{ title: string; options: Record<string, unknown> }> = [];
  const store = (name: string) => { if (!stores.has(name)) stores.set(name, new Map()); return stores.get(name)!; };
  const fetch = vi.fn(async (input: Request | string) => {
    const url = new URL(typeof input === "string" ? input : input.url, origin);
    fetched.push(url.pathname);
    if (options.failing?.includes(url.pathname)) throw new TypeError("network down");
    const page = url.pathname.endsWith("/") || !url.pathname.includes(".");
    return new Response(`network ${url.pathname}`, { status: 200, headers: { "content-type": page ? "text/html" : "text/javascript" } });
  });
  const caches = {
    open: async (name: string) => ({
      match: async (key: string) => store(name).get(new URL(key, origin).pathname)?.clone(),
      put: async (key: string, response: Response) => { store(name).set(new URL(key, origin).pathname, response); },
    }),
    match: async (key: string) => {
      const path = new URL(key, origin).pathname;
      for (const entries of stores.values()) {
        const hit = entries.get(path);
        if (hit) return hit.clone();
      }
      return undefined;
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const opened: string[] = [];
  const posted: unknown[] = [];
  const clientsList: Array<{ url: string; focus: () => Promise<void>; postMessage: (m: unknown) => void }> = [];
  const self = {
    addEventListener: (name: string, handler: Handler) => { handlers[name] = handler; },
    location: { origin },
    navigator: { language: "en-GB" },
    skipWaiting: vi.fn(async () => undefined),
    registration: { showNotification: async (title: string, opts: Record<string, unknown>) => { notifications.push({ title, options: opts }); } },
    clients: { matchAll: async () => clientsList, openWindow: async (url: string) => { opened.push(url); } },
  };
  // In a real worker a relative URL resolves against the worker's own address.
  const WorkerRequest = class extends Request { constructor(input: string, init?: RequestInit) { super(new URL(input, origin), init); } };
  runInNewContext(source, { self, caches, fetch, Request: WorkerRequest, Response, URL, TextEncoder, btoa, Date, JSON, String, Array, Number, Promise, Set });
  const dispatch = async (name: string, extra: Record<string, unknown>) => {
    let work: Promise<unknown> = Promise.resolve();
    let answer: Promise<Response> | null = null;
    handlers[name]!({ ...extra, waitUntil: (promise: Promise<unknown>) => { work = promise; }, respondWith: (promise: Promise<Response>) => { answer = promise; } });
    await work;
    return answer as Promise<Response> | null;
  };
  return { handlers, stores, fetched, notifications, opened, posted, clientsList, self, dispatch };
}

const built = withPrecache(swSource, files);
const version = JSON.parse(/const PRECACHE = (\{.*\});/.exec(built)![1]!).version as string;

describe("owner app precache list (build)", () => {
  it("lists the entry, its imports, lazy screens and their CSS, and skips worker files, Help pictures and index.html", () => {
    const chunk = (fileName: string, extra: Partial<Record<string, unknown>> = {}) => ({ type: "chunk", fileName, isEntry: false, imports: [], dynamicImports: [], viteMetadata: { importedCss: new Set<string>() }, ...extra });
    const bundle = {
      a: chunk("assets/index-Ds7_WOAm.js", { isEntry: true, imports: ["assets/select-nd6WOvXh.js"], dynamicImports: ["assets/live-editor-screen-Bh-fwZ-2.js"], viteMetadata: { importedCss: new Set(["assets/index-Ds7_WOAm.css"]) } }),
      b: chunk("assets/select-nd6WOvXh.js"),
      c: chunk("assets/live-editor-screen-Bh-fwZ-2.js", { viteMetadata: { importedCss: new Set(["assets/live-editor-screen-CDDTOzez.css"]) } }),
      d: { type: "asset", fileName: "assets/avif_enc-Co4TcJko.wasm" },
      e: { type: "asset", fileName: "assets/automatic-compression-worker-D3FaGKiq.js" },
      f: { type: "asset", fileName: "index.html" },
      g: { type: "asset", fileName: "assets/change-price-1.en-Qw3rTy9_.webp" },
    } as unknown as OutputBundle;
    expect(precacheFiles(bundle)).toEqual(["/assets/index-Ds7_WOAm.css", "/assets/index-Ds7_WOAm.js", "/assets/live-editor-screen-Bh-fwZ-2.js",
      "/assets/live-editor-screen-CDDTOzez.css", "/assets/select-nd6WOvXh.js"]);
  });

  it("gives every build with other files a new worker version, so phones see the update", () => {
    expect(swSource).toContain(PRECACHE_MARKER);
    const other = JSON.parse(/const PRECACHE = (\{.*\});/.exec(withPrecache(swSource, [...files, "/assets/new-DDDDDDDD.js"]))![1]!).version;
    expect(other).not.toBe(version);
    expect(withPrecache(swSource, files)).toBe(built);
    expect(() => withPrecache("self.x = 1;", files)).toThrow(/PRECACHE line/);
  });
});

describe("owner app service worker (pager-sw.js)", () => {
  it("saves every listed file on install, and a dropped connection never fails the install", async () => {
    const worker = loadWorker(built, { failing: ["/assets/overview-CCCCCCCC.js"] });
    await expect(worker.dispatch("install", {})).resolves.toBeNull();
    // the listed files that loaded, plus the app page kept for opening the app with no connection
    expect([...worker.stores.get(`nextap-owner-app-${version}`)!.keys()].sort()).toEqual([...files.slice(0, 2), "/owner/"].sort());
    expect(worker.self.skipWaiting).not.toHaveBeenCalled();
  });

  it("answers listed files from the phone, fetches a file missing from the cache once and keeps it", async () => {
    const worker = loadWorker(built, { failing: ["/assets/overview-CCCCCCCC.js"] });
    await worker.dispatch("install", {});
    const before = worker.fetched.length;
    const hit = (await worker.dispatch("fetch", { request: new Request(`${origin}/assets/index-AAAAAAAA.js`) })) as unknown as Response;
    expect(await hit.text()).toBe("network /assets/index-AAAAAAAA.js");
    expect(worker.fetched.length).toBe(before);
    worker.fetched.length = 0;
    const miss = loadWorker(built);
    const answer = await miss.dispatch("fetch", { request: new Request(`${origin}/assets/overview-CCCCCCCC.js`) });
    expect((answer as unknown as Response).status).toBe(200);
    expect(miss.stores.get(`nextap-owner-app-${version}`)!.has("/assets/overview-CCCCCCCC.js")).toBe(true);
  });

  it("returns 504 when a listed file misses every cache while offline", async () => {
    const worker = loadWorker(built, { failing: ["/assets/overview-CCCCCCCC.js"] });
    const answer = await worker.dispatch("fetch", { request: new Request(`${origin}/assets/overview-CCCCCCCC.js`) });
    expect((answer as unknown as Response).status).toBe(504);
  });

  it("uses a listed file kept in an older app cache when the network is offline", async () => {
    const worker = loadWorker(built, { failing: ["/assets/overview-CCCCCCCC.js"] });
    worker.stores.set("nextap-owner-app-oldversion", new Map([["/assets/overview-CCCCCCCC.js", new Response("old file", { status: 200 })]]));
    const answer = await worker.dispatch("fetch", { request: new Request(`${origin}/assets/overview-CCCCCCCC.js`) });
    expect(await (answer as unknown as Response).text()).toBe("old file");
  });

  it("uses a listed file cache hit while the network is offline", async () => {
    const worker = loadWorker(built, { failing: ["/assets/overview-CCCCCCCC.js"] });
    worker.stores.set(`nextap-owner-app-${version}`, new Map([["/assets/overview-CCCCCCCC.js", new Response("saved file", { status: 200 })]]));
    const answer = await worker.dispatch("fetch", { request: new Request(`${origin}/assets/overview-CCCCCCCC.js`) });
    expect(await (answer as unknown as Response).text()).toBe("saved file");
  });

  it("leaves index.html, API calls, writes, other files and other sites to the network", async () => {
    const worker = loadWorker(built);
    for (const request of [
      new Request(`${origin}/owner/`, { headers: { accept: "text/html" } }),
      new Request(`${origin}/owner/discovery`),
      new Request(`${origin}/owner/businesses/b/pages/p/pager/subscriptions`, { method: "POST", body: "{}" }),
      new Request(`${origin}/assets/avif_enc-Co4TcJko.wasm`),
      new Request(`${origin}/pager-sw.js`),
      new Request(`https://cdn.example/assets/index-AAAAAAAA.js`),
    ]) expect(await worker.dispatch("fetch", { request })).toBeNull();
  });

  it("does nothing extra in vite dev, where the list is empty", async () => {
    const worker = loadWorker(swSource);
    await worker.dispatch("install", {});
    expect(worker.fetched).toEqual([]);
    expect(await worker.dispatch("fetch", { request: new Request(`${origin}/assets/index-AAAAAAAA.js`) })).toBeNull();
  });

  it("removes older app caches on activate and leaves other caches alone", async () => {
    const worker = loadWorker(built);
    await worker.dispatch("install", {});
    const caches = worker.stores;
    caches.set("nextap-owner-app-oldversion", new Map());
    caches.set("someone-else", new Map());
    await worker.dispatch("activate", {});
    expect([...caches.keys()].sort()).toEqual([`nextap-owner-app-${version}`, "someone-else"]);
  });

  it("takes over only when the app's Update button asks", async () => {
    const worker = loadWorker(built);
    worker.handlers.message!({ data: { type: "something-else" } });
    expect(worker.self.skipWaiting).not.toHaveBeenCalled();
    worker.handlers.message!({ data: { type: UPDATE_MESSAGE } });
    expect(worker.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it("still shows pager orders and opens them in the app, as before", async () => {
    const worker = loadWorker(built);
    const payload = { table: "4", name: "Mona", items: [{ q: 2, n: "Latte", o: ["Oat"] }], note: "No sugar", b: "biz1", p: "page1" };
    await worker.dispatch("push", { data: { json: () => payload } });
    const shown = worker.notifications[0]!;
    expect(shown.title).toBe("Table 4 · Mona");
    expect(shown.options.body).toBe("2 × Latte (Oat)\nNote: No sugar");
    expect(shown.options.requireInteraction).toBe(true);
    expect(String(shown.options.tag)).toMatch(/^pager-4-\d+-[a-z0-9-]+$/);
    expect((shown.options.data as { url: string }).url).toBe("/owner/businesses/biz1/pages/page1/pager-devices");
    await worker.dispatch("push", { data: { json: () => ({ kind: "test" }) } });
    expect(worker.notifications[1]!.title).toBe("Test ring");
    await worker.dispatch("notificationclick", { notification: { close: () => undefined, data: shown.options.data } });
    expect(worker.opened[0]).toMatch(/^https:\/\/owner\.nextap\.example\/owner\/businesses\/biz1\/pages\/page1\/pager-devices#order=/);
  });

  it("opens only this app's own owner pages from a notification, never another site's address", async () => {
    const worker = loadWorker(built);
    for (const url of ["https://evil.example/owner/steal", "//evil.example/owner/steal", "http://owner.nextap.example/owner/x", "/settings"]) {
      await worker.dispatch("notificationclick", { notification: { close: () => undefined, data: { url, order: { table: "1" } } } });
    }
    expect(worker.opened).toEqual(Array(4).fill(`${origin}/owner/`));
    await worker.dispatch("notificationclick", { notification: { close: () => undefined, data: { url: `${origin}/owner/orders` } } });
    expect(worker.opened[4]).toBe(`${origin}/owner/orders`);
  });
});

type FakeWorker = { state: string; postMessage: ReturnType<typeof vi.fn>; listeners: Array<() => void>; addEventListener: (n: string, h: () => void) => void };
const fakeWorker = (state: string): FakeWorker => {
  const worker: FakeWorker = { state, postMessage: vi.fn(), listeners: [], addEventListener: (_n, h) => { worker.listeners.push(h); } };
  return worker;
};

function fakeContainer(options: { controller: boolean | string; waiting?: FakeWorker; installing?: FakeWorker }) {
  const listeners: Record<string, Array<() => void>> = {};
  const registration = { waiting: options.waiting ?? null, installing: options.installing ?? null, update: vi.fn(async () => undefined),
    addEventListener: (name: string, handler: () => void) => { (listeners[`reg:${name}`] ??= []).push(handler); } };
  const container = {
    // true: the owner app's own worker runs the page; a string: another worker's script (a guest page's /sw.js)
    controller: options.controller ? { scriptURL: `https://owner.example${options.controller === true ? "/pager-sw.js" : options.controller}` } : null,
    register: vi.fn(async () => registration),
    addEventListener: (name: string, handler: () => void) => { (listeners[name] ??= []).push(handler); },
  };
  const doc = { visibilityState: "visible", addEventListener: (name: string, handler: () => void) => { (listeners[`doc:${name}`] ??= []).push(handler); }, removeEventListener: () => undefined };
  const fire = (name: string) => { for (const handler of listeners[name] ?? []) handler(); };
  return { container, registration, doc, fire };
}

describe("owner app update banner logic", () => {
  it("registers the same worker and scope the pager uses", async () => {
    const fake = fakeContainer({ controller: false });
    const updates = await watchOwnerAppUpdates(fake.container as never, fake.doc as never, vi.fn(), { onUpdateReady: vi.fn() });
    expect(fake.container.register).toHaveBeenCalledWith("/pager-sw.js", { scope: "/owner/" });
    updates.stop();
  });

  it("shows no banner on the very first install", async () => {
    const installing = fakeWorker("installing");
    const fake = fakeContainer({ controller: false, installing });
    const onUpdateReady = vi.fn();
    const updates = await watchOwnerAppUpdates(fake.container as never, fake.doc as never, vi.fn(), { onUpdateReady });
    installing.state = "installed";
    installing.listeners.forEach((handler) => handler());
    expect(onUpdateReady).not.toHaveBeenCalled();
    updates.stop();
  });

  it("offers a waiting new version, switches only on Update, then reloads once", async () => {
    const waiting = fakeWorker("installed");
    const fake = fakeContainer({ controller: true, waiting });
    const onUpdateReady = vi.fn();
    const reload = vi.fn();
    const updates = await watchOwnerAppUpdates(fake.container as never, fake.doc as never, reload, { onUpdateReady });
    expect(onUpdateReady).toHaveBeenCalledTimes(1);
    expect(waiting.postMessage).not.toHaveBeenCalled();
    updates.applyUpdate();
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: UPDATE_MESSAGE });
    fake.fire("controllerchange");
    expect(reload).toHaveBeenCalledTimes(1);
    updates.stop();
  });

  it("offers a reload when another tab updated, without reloading on its own", async () => {
    const fake = fakeContainer({ controller: true });
    const onUpdateReady = vi.fn();
    const reload = vi.fn();
    const updates = await watchOwnerAppUpdates(fake.container as never, fake.doc as never, reload, { onUpdateReady });
    fake.fire("controllerchange");
    expect(reload).not.toHaveBeenCalled();
    expect(onUpdateReady).toHaveBeenCalledTimes(1);
    updates.stop();
  });

  it("shows no banner when a guest page's worker ran the page before ours first installed (job 7)", async () => {
    const installing = fakeWorker("installing");
    const fake = fakeContainer({ controller: "/sw.js", installing });
    const onUpdateReady = vi.fn();
    const updates = await watchOwnerAppUpdates(fake.container as never, fake.doc as never, vi.fn(), { onUpdateReady });
    installing.state = "installed";
    installing.listeners.forEach((handler) => handler());
    fake.container.controller = { scriptURL: "https://owner.example/pager-sw.js" };
    fake.fire("controllerchange");
    expect(onUpdateReady).not.toHaveBeenCalled();
    // a later real update to our own worker still shows it
    const next = fakeWorker("installing");
    fake.registration.installing = next as never;
    fake.fire("reg:updatefound");
    next.state = "installed";
    next.listeners.forEach((handler) => handler());
    expect(onUpdateReady).toHaveBeenCalledTimes(1);
    updates.stop();
  });

  it("checks for a new version when the app comes back, at most every 30 minutes", async () => {
    let clock = 0;
    const fake = fakeContainer({ controller: true });
    const updates = await watchOwnerAppUpdates(fake.container as never, fake.doc as never, vi.fn(), { onUpdateReady: vi.fn(), now: () => clock });
    fake.fire("doc:visibilitychange");
    expect(fake.registration.update).not.toHaveBeenCalled();
    clock = 31 * 60 * 1000;
    fake.fire("doc:visibilitychange");
    fake.fire("doc:visibilitychange");
    expect(fake.registration.update).toHaveBeenCalledTimes(1);
    updates.stop();
  });
});
