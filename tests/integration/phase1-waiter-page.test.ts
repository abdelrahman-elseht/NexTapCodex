import { readFile, readdir } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

// The waiter scan page (tier 2 and up): publishing a page that has a menu writes b/<slug>/waiter beside b/<slug>,
// and /b/<slug>/waiter serves it. The browser part is covered by tests/unit/site-waiter-page.test.ts.
const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const publicFolder = new URL("../../workers/phase1-foundation/public", import.meta.url);
const profile = {
  language: "en", direction: "ltr", brandName: "Waiter Cafe", businessName: "Waiter Cafe",
  logo: { src: "logo.svg", alt: "Waiter Cafe" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Waiter test" }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Waiter Cafe" },
};

describe("waiter scan page on the static host", () => {
  let runtime: Miniflare | undefined;
  afterEach(async () => runtime?.dispose());

  it("is written on publish for a tier 2 page with a menu, and served with its own policy", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "waiter-page" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await runtime.getD1Database("DB");
    for (const name of (await readdir("infra/cloudflare/d1/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
      const source = await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8");
      for (const sql of source.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(sql)) await DB.prepare(sql).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    await DB.prepare("INSERT INTO staff_slug_capabilities (subject, granted_by, granted_at) VALUES ('test-admin', 'test-admin', '2026-11-30T00:00:00Z')").run();
    const PUBLIC_OUTPUT = await runtime.getR2Bucket("PUBLIC_OUTPUT");
    const ASSETS = { fetch: async (input: string) => {
      try { return new Response(await readFile(new URL(`.${new URL(input).pathname}`, `${publicFolder.href}/`))); }
      catch { return new Response("missing", { status: 404 }); }
    } };
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB, PUBLIC_OUTPUT,
      PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"), LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"), ASSETS,
    } as unknown as Env;
    const request = (path: string, method = "GET", body?: unknown, extra: Record<string, string> = {}) => app.request(path, {
      method, headers: { ...headers, ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, env);
    const base = "/admin/businesses/waiter-business/pages/waiter-page";

    expect((await request("/admin/businesses", "POST", { businessId: "waiter-business", name: "Waiter business", imagePlanTier: "T2" })).status).toBe(201);
    expect((await request("/admin/businesses/waiter-business/pages", "POST", {
      pageId: "waiter-page", title: "Waiter page", slug: "waiter-cafe", language: "en", templateId: "profile-default", initialProfile: profile,
    })).status).toBe(201);
    const catalog = await request(`${base}/catalog`, "PUT", {
      expectedRevision: 1, categories: [{ id: "drinks", title: { en: "Drinks", ar: "مشروبات" } }],
      products: [
        { id: "coffee", productCode: "coffee", title: { en: "Coffee", ar: "قهوة" }, options: [], priceMinor: 5000, visible: true, priceVisible: true, categoryIds: ["drinks"] },
        { id: "tea", productCode: "tea", title: { en: "Tea", ar: "شاي" }, options: [], priceMinor: 3000, visible: true, priceVisible: true, categoryIds: ["drinks"] },
      ],
    });
    expect(catalog.status, await catalog.clone().text()).toBe(200);
    const catalogPublished = await request(`${base}/catalog/publish`, "POST", { expectedRevision: 2 });
    expect([200, 202], await catalogPublished.clone().text()).toContain(catalogPublished.status);
    const published = await request(`${base}/publish`, "POST", { expectedDraftRevision: 1, operationId: "waiter-1", idempotencyKey: "waiter-1" });
    expect(published.status, await published.clone().text()).toBe(200);

    // The guest page knows it may show the table code (tier 2 and up) ...
    const guestPage = await (await PUBLIC_OUTPUT.get("b/waiter-cafe"))!.text();
    expect(guestPage).toContain('"waiter":1');
    // ... and has no live orders to the cashier (tier 3 and up), so its dine-in cart ends in that code.
    expect(guestPage).toContain('"publicPageSlug":null');
    // ... and the waiter page beside it carries the menu and the café's name, with the page policy in its metadata.
    const stored = await PUBLIC_OUTPUT.get("b/waiter-cafe/waiter");
    expect(stored).not.toBeNull();
    expect(stored!.httpMetadata).toMatchObject({ contentType: "text/html; charset=utf-8", cacheControl: "public, max-age=60, s-maxage=86400" });
    expect(stored!.customMetadata?.csp).toContain("script-src 'self'");
    const html = await stored!.text();
    expect(html).toContain("Waiter Cafe");
    expect(html).toContain("Table orders");
    expect(html).toContain('"Coffee"');
    // ... and loads its own script and the QR drawing script at the guest page's hashed, immutable names, and its script
    // starts the QR reader worker by its hashed name (cache audit M4), each stored in R2 at publish.
    const guestMap = JSON.parse(/<script type="application\/json" id="nextap-asset-map">([^<]*)<\/script>/.exec(guestPage)![1]!) as Record<string, string>;
    const hashedWaiter = guestMap["/profile-assets/waiter.js"]!;
    const hashedQr = guestMap["/profile-assets/site/assets/vendor/gold-qr-swarm.js"]!;
    expect(hashedWaiter).toMatch(/^\/profile-assets\/waiter\.[a-f0-9]{16}\.js$/);
    expect(html).toContain(`<script src="${hashedQr}" defer></script>\n<script src="${hashedWaiter}" defer></script>`);
    const waiterScript = await (await PUBLIC_OUTPUT.get(hashedWaiter.slice(1)))!.text();
    const hashedWorker = /'(\/profile-assets\/site\/assets\/vendor\/qr-reader-worker\.[a-f0-9]{16}\.js)'/.exec(waiterScript)?.[1];
    expect(hashedWorker).toBeDefined();
    for (const path of [hashedWaiter, hashedQr, hashedWorker!]) {
      expect((await PUBLIC_OUTPUT.head(path.slice(1)))?.httpMetadata?.cacheControl, path).toBe("public, max-age=31536000, immutable");
      const file = await request(path);
      expect(file.status, path).toBe(200);
      expect(file.headers.get("cache-control"), path).toBe("public, max-age=31536000, immutable");
    }
    // ... and the free-item page beside it draws its code with the same hashed QR script.
    expect(await (await PUBLIC_OUTPUT.get("b/waiter-cafe/free"))!.text()).toContain(`<script src="${hashedQr}" defer></script>`);
    // ... and signs up for offline use with the same service worker script the guest page loads, at its stored name (job 7 call 9).
    const swRegister = /<script src="(\/profile-assets\/site\/sw-register[^"]*)"/.exec(guestPage)?.[1];
    expect(swRegister).toBeTruthy();
    expect(html).toContain(`<script src="${swRegister}" defer></script>`);
    expect(await PUBLIC_OUTPUT.head(swRegister!.slice(1))).not.toBeNull();
    expect(html).not.toContain("+15551234567");
    // Its plain name stays stored with the other shared files, for waiter pages written before it was hashed.
    expect(await PUBLIC_OUTPUT.head("profile-assets/waiter.js")).not.toBeNull();

    // The app's own route serves the stored copy with the policy and answers a repeat with 304.
    const served = await request("/b/waiter-cafe/waiter");
    expect(served.status).toBe(200);
    expect(await served.text()).toBe(html);
    expect(served.headers.get("content-security-policy")).toBe(stored!.customMetadata?.csp);
    expect(served.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect((await request("/b/waiter-cafe/waiter", "GET", undefined, { "if-none-match": served.headers.get("etag")! })).status).toBe(304);
    expect((await request("/b/no-such-cafe/waiter")).status).toBe(404);

    // With the stored copy gone, the route renders the same page from the live publication.
    await PUBLIC_OUTPUT.delete("b/waiter-cafe/waiter");
    const rendered = await request("/b/waiter-cafe/waiter");
    expect(rendered.status).toBe(200);
    expect(await rendered.text()).toBe(html);

    // Taking the page offline removes its waiter page too, and putting it back writes it again.
    const availability = (state: string, id: string) => request(`${base}/availability`, "POST", {
      state, reason: "test", operationId: id, idempotencyKey: id });
    expect((await availability("unavailable", "off-1")).status).toBe(204);
    expect(await PUBLIC_OUTPUT.head("b/waiter-cafe/waiter")).toBeNull();
    expect((await request("/b/waiter-cafe/waiter")).status).toBe(404);
    expect((await availability("available", "on-1")).status).toBe(204);
    expect(await (await PUBLIC_OUTPUT.get("b/waiter-cafe/waiter"))!.text()).toBe(html);

    // Changing the tier republishes the live page at once: down to tier 1 drops the menu and the waiter page ...
    const tierPath = "/admin/businesses/waiter-business/plan-tier";
    const changeTier = async (tier: number) => {
      const { revision } = await (await request(tierPath)).json() as { revision: number };
      const changed = await request(tierPath, "PUT", { tier, reason: "Plan change test", expectedRevision: revision });
      expect(changed.status, await changed.clone().text()).toBe(200);
      return changed.json() as Promise<{ tier: number; republished: Array<{ pageId: string; republished: boolean }> }>;
    };
    expect(await changeTier(1)).toMatchObject({ tier: 1, republished: [{ pageId: "waiter-page", republished: true }] });
    expect(await PUBLIC_OUTPUT.head("b/waiter-cafe/waiter")).toBeNull();
    // the link still answers a short page that says why, not the app's JSON (job 7)
    const tierOne = await request("/b/waiter-cafe/waiter");
    expect(tierOne.status).toBe(404);
    expect(tierOne.headers.get("content-type")).toContain("text/html");
    expect(await tierOne.text()).toContain("doesn't include the waiter page");
    expect(await (await PUBLIC_OUTPUT.get("b/waiter-cafe"))!.text()).not.toContain('"waiter":1');
    // ... and back up to tier 2 brings both back, with no publish from the owner.
    expect((await changeTier(2)).republished).toEqual([{ pageId: "waiter-page", republished: true }]);
    expect(await (await PUBLIC_OUTPUT.get("b/waiter-cafe/waiter"))!.text()).toBe(html);
    expect(await (await PUBLIC_OUTPUT.get("b/waiter-cafe"))!.text()).toContain('"waiter":1');

    // A type without on-site orders (pharmacy: delivery only) has tables nowhere, so tier 2 with a menu still gets no waiter page.
    expect((await request("/admin/businesses", "POST", { businessId: "shop-business", name: "Shop business", imagePlanTier: "T2" })).status).toBe(201);
    expect((await request("/admin/businesses/shop-business/pages", "POST", {
      pageId: "shop-page", title: "Shop page", slug: "shop-pharmacy", language: "en", templateId: "profile-default", initialProfile: profile, businessTypePresetId: "pharmacy",
    })).status).toBe(201);
    const shopBase = "/admin/businesses/shop-business/pages/shop-page";
    const shopCatalog = await request(`${shopBase}/catalog`, "PUT", {
      expectedRevision: 1, categories: [{ id: "care", title: { en: "Care", ar: "عناية" } }],
      products: [{ id: "balm", productCode: "balm", title: { en: "Balm", ar: "مرهم" }, options: [], priceMinor: 5000, visible: true, priceVisible: true, categoryIds: ["care"] }],
    });
    expect(shopCatalog.status, await shopCatalog.clone().text()).toBe(200);
    const shopCatalogPublished = await request(`${shopBase}/catalog/publish`, "POST", { expectedRevision: 2 });
    expect([200, 202], await shopCatalogPublished.clone().text()).toContain(shopCatalogPublished.status);
    const shopPublished = await request(`${shopBase}/publish`, "POST", { expectedDraftRevision: 1, operationId: "shop-1", idempotencyKey: "shop-1" });
    expect(shopPublished.status, await shopPublished.clone().text()).toBe(200);
    expect(await (await PUBLIC_OUTPUT.get("b/shop-pharmacy"))!.text()).not.toContain('"waiter":1');
    expect(await PUBLIC_OUTPUT.head("b/shop-pharmacy/waiter")).toBeNull();

    // A restaurant that switched on-site off (pickup and delivery only) has no tables either.
    expect((await request("/admin/businesses", "POST", { businessId: "togo-business", name: "To-go business", imagePlanTier: "T2" })).status).toBe(201);
    expect((await request("/admin/businesses/togo-business/pages", "POST", {
      pageId: "togo-page", title: "To-go page", slug: "togo-cafe", language: "en", templateId: "profile-default",
      initialProfile: { ...profile, orderModes: ["pickup", "delivery"] }, businessTypePresetId: "restaurant",
    })).status).toBe(201);
    const togoBase = "/admin/businesses/togo-business/pages/togo-page";
    const togoCatalog = await request(`${togoBase}/catalog`, "PUT", {
      expectedRevision: 1, categories: [{ id: "togo-drinks", title: { en: "Drinks", ar: "مشروبات" } }],
      products: [{ id: "togo-coffee", productCode: "togo-coffee", title: { en: "Coffee", ar: "قهوة" }, options: [], priceMinor: 5000, visible: true, priceVisible: true, categoryIds: ["togo-drinks"] }],
    });
    expect(togoCatalog.status, await togoCatalog.clone().text()).toBe(200);
    const togoCatalogPublished = await request(`${togoBase}/catalog/publish`, "POST", { expectedRevision: 2 });
    expect([200, 202], await togoCatalogPublished.clone().text()).toContain(togoCatalogPublished.status);
    const togoPublished = await request(`${togoBase}/publish`, "POST", { expectedDraftRevision: 1, operationId: "togo-1", idempotencyKey: "togo-1" });
    expect(togoPublished.status, await togoPublished.clone().text()).toBe(200);
    const togoPage = await (await PUBLIC_OUTPUT.get("b/togo-cafe"))!.text();
    expect(togoPage).not.toContain('"id":"dine_in"');
    expect(togoPage).not.toContain('"waiter":1');
    expect(await PUBLIC_OUTPUT.head("b/togo-cafe/waiter")).toBeNull();

    // The local demo's page (LOCAL_DEMO_PAGE_SLUG) has its waiter page even never published, as on the public demo.
    expect((await request("/admin/businesses", "POST", { businessId: "demo-business", name: "Demo business", imagePlanTier: "T4" })).status).toBe(201);
    expect((await request("/admin/businesses/demo-business/pages", "POST", {
      pageId: "demo-page", title: "Demo page", slug: "demo-cafe", language: "en", templateId: "profile-default", initialProfile: profile,
    })).status).toBe(201);
    expect((await request("/b/demo-cafe/waiter")).status).toBe(404);
    const demoEnv = { ...env, LOCAL_DEMO_PAGE_SLUG: "demo-cafe" } as Env;
    for (const path of ["/b/demo-cafe/waiter", "/local/live/b/demo-cafe/waiter"]) {
      const demo = await app.request(path, { headers }, demoEnv);
      expect(demo.status, path).toBe(200);
      expect(await demo.text()).toMatch(/\/profile-assets\/waiter(?:\.[a-f0-9]{16})?\.js/);
    }
  });
});
