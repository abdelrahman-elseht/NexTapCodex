import { readFile, readdir } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { purgePublicUrls, refreshQueuedStaticPages } from "../../workers/phase1-foundation/src/domain/public-static-host";
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";
import { pageVersionOf } from "../../workers/phase1-foundation/src/profile-ui/site/site-version";

const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const publicFolder = new URL("../../workers/phase1-foundation/public", import.meta.url);
const profile = {
  language: "en", direction: "ltr", brandName: "Static", businessName: "Static",
  logo: { src: "logo.svg", alt: "Static" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Static" }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Static" },
};

/** Counts every R2 call and every D1 statement or batch that goes through these bindings. */
function counted<T extends object>(target: T, counts: Record<string, number>, prefix: string): T {
  return new Proxy(target, { get(object, key, receiver) {
    const value = Reflect.get(object, key, receiver);
    if (typeof value !== "function") return value;
    return (...args: unknown[]) => {
      const name = String(key);
      if (prefix === "r2" || name === "batch") counts[`${prefix}.${name}`] = (counts[`${prefix}.${name}`] ?? 0) + 1;
      const result = (value as (...inner: unknown[]) => unknown).apply(object, args);
      if (prefix === "d1" && name === "prepare") return statement(result as object, counts);
      return result;
    };
  } });
}
function statement(target: object, counts: Record<string, number>): object {
  return new Proxy(target, { get(object, key, receiver) {
    const value = Reflect.get(object, key, receiver);
    if (typeof value !== "function") return value;
    return (...args: unknown[]) => {
      const name = String(key);
      const result = (value as (...inner: unknown[]) => unknown).apply(object, args);
      if (name === "bind") return statement(result as object, counts);
      if (["first", "all", "run", "raw"].includes(name)) counts["d1.query"] = (counts["d1.query"] ?? 0) + 1;
      return result;
    };
  } });
}

describe("static public host in R2", () => {
  let runtime: Miniflare | undefined;
  afterEach(async () => { vi.restoreAllMocks(); await runtime?.dispose(); });

  it("keeps b/<slug>, media and shared files in step with publish, availability, rollback and rename", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "static-host" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const rawDb = await runtime.getD1Database("DB");
    for (const name of (await readdir("infra/cloudflare/d1/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
      const source = await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8");
      for (const sql of source.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(sql)) await rawDb.prepare(sql).run();
      }
    }
    await rawDb.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    await rawDb.prepare("INSERT INTO staff_slug_capabilities (subject, granted_by, granted_at) VALUES ('test-admin', 'test-admin', '2026-11-30T00:00:00Z')")
      .run();
    const ASSETS = { fetch: async (input: string) => {
      try { return new Response(await readFile(new URL(`.${new URL(input).pathname}`, `${publicFolder.href}/`))); }
      catch { return new Response("missing", { status: 404 }); }
    } };
    const counts: Record<string, number> = {};
    const rawBucket = await runtime.getR2Bucket("PUBLIC_OUTPUT");
    const PUBLIC_OUTPUT = counted(rawBucket, counts, "r2");
    const DB = counted(rawDb, counts, "d1");
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT, PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"), ASSETS,
    } as unknown as Env;
    const request = (path: string, method = "GET", body?: unknown, extra: Record<string, string> = {}) => app.request(path, {
      method, headers: { ...headers, ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, env);
    const reset = () => { for (const key of Object.keys(counts)) delete counts[key]; };
    const snapshot = () => ({ ...counts });
    const base = "/admin/businesses/static-business/pages/static-page";

    expect((await request("/admin/businesses", "POST", { businessId: "static-business", name: "Static business", imagePlanTier: "T2" })).status).toBe(201);
    expect((await request("/admin/businesses/static-business/pages", "POST", {
      pageId: "static-page", title: "Static page", slug: "static-page", language: "en", templateId: "profile-default", initialProfile: profile,
    })).status).toBe(201);
    const sourceBytes = Uint8Array.from(atob(opaqueAvif), (character) => character.charCodeAt(0));
    const upload = await app.request(`${base}/media`, {
      method: "PUT", headers: { ...headers, "content-type": "image/avif" }, body: sourceBytes,
    }, env);
    expect(upload.status).toBe(201);
    const uploaded = await upload.json() as { id: string };
    expect((await request(`${base}/sections/profile-view`, "PUT", {
      expectedRevision: 1, content: { ...profile, cover: { ...profile.cover, mediaAssetId: uploaded.id } },
    })).status).toBe(200);

    // Before this change the only way to view a published page was the Worker route, which reads D1 and R2 per view.
    const publish = async (id: string, revision = 2) => {
      const response = await request(`${base}/publish`, "POST", { expectedDraftRevision: revision, operationId: id, idempotencyKey: id });
      expect(response.status).toBe(200);
      return await response.json() as { htmlKey: string; manifestKey: string; publicationId: string; version: number };
    };
    reset();
    const first = await publish("static-1");
    const publishCounts = snapshot();
    const html = await (await rawBucket.get(first.htmlKey))!.text();

    // b/<slug> is the published HTML byte for byte, with the page policy and the version it came from.
    const pageObject = await rawBucket.get("b/static-page");
    expect(pageObject).not.toBeNull();
    expect(await pageObject!.text()).toBe(html);
    expect(pageObject!.httpMetadata).toMatchObject({ contentType: "text/html; charset=utf-8", cacheControl: "public, max-age=60, s-maxage=86400" });
    expect(pageObject!.customMetadata?.publicationId).toBe(first.publicationId);
    expect(await rawDb.prepare("SELECT COUNT(*) AS n FROM static_page_sync").first<{ n: number }>()).toEqual({ n: 0 });
    // Its free-item page is written beside it, with the same page policy (it holds business-level facts only).
    expect((await rawBucket.head("b/static-page/free"))?.httpMetadata).toMatchObject({ contentType: "text/html; charset=utf-8", cacheControl: "public, max-age=60, s-maxage=86400" });
    // A page with no menu has no waiter scan page (tests/integration/phase1-waiter-page.test.ts covers one that has).
    expect(await rawBucket.head("b/static-page/waiter")).toBeNull();

    // The photo is at the path the page links to, and the plain files the page loads by name are stored.
    const mediaPath = /(\/media\/[A-Za-z0-9_%.-]+\.avif)/.exec(html)?.[1];
    expect(mediaPath).toBeTruthy();
    const media = await rawBucket.get(mediaPath!.slice(1));
    expect(new Uint8Array(await media!.arrayBuffer())).toEqual(sourceBytes);
    expect(media!.httpMetadata?.cacheControl).toBe("public, max-age=31536000, immutable");
    for (const key of ["sw.js", "profile-assets/profile-sw-routing.js", "profile-assets/site/assets/vendor/gold-qr-swarm.js", "profile-assets/site/assets/vendor/qr-reader-worker.js", "profile-assets/waiter.js", "profile-assets/waiter-help.js"]) {
      const stored = await rawBucket.get(key);
      expect(stored, key).not.toBeNull();
      expect(await stored!.text()).toBe(await readFile(new URL(`./${key}`, `${publicFolder.href}/`), "utf8"));
    }
    expect((await rawBucket.head("sw.js"))!.httpMetadata?.cacheControl).toBe("no-cache");
    // Every hashed site file the page names is in R2 under its own path, so the host serves it as is.
    for (const match of html.matchAll(/\b(?:src|href)="\/(profile-assets\/site\/[^"]+\.[a-f0-9]{16}\.(?:css|js|woff2))"/g)) {
      expect(await rawBucket.head(match[1]!), match[1]).not.toBeNull();
    }

    // The local stand-in for the host serves the copy with the same headers, and a 304 for the same version.
    reset();
    const served = await request("/b/static-page");
    const staticViewCounts = snapshot();
    expect(served.status).toBe(200);
    expect(await served.text()).toBe(html);
    expect(served.headers.get("cache-control")).toBe("public, max-age=60, s-maxage=86400");
    const etag = served.headers.get("etag")!;
    expect((await request("/b/static-page", "GET", undefined, { "if-none-match": etag })).status).toBe(304);
    expect((await request(mediaPath!)).status).toBe(200);
    reset();
    expect((await request(`/local/live/b/static-page`)).status).toBe(200);
    const workerViewCounts = snapshot();

    // A second publish of the same content leaves media and shared files alone and rewrites only the page copy.
    reset();
    const second = await publish("static-2");
    const republishCounts = snapshot();
    expect((await rawBucket.head("b/static-page"))!.customMetadata?.publicationId).toBe(second.publicationId);

    // Unavailable removes the copy; available brings it back.
    const availability = (state: string, id: string) => request(`${base}/availability`, "POST", {
      state, reason: "test", operationId: id, idempotencyKey: id });
    expect((await availability("unavailable", "off-1")).status).toBe(204);
    expect(await rawBucket.head("b/static-page")).toBeNull();
    expect((await request("/b/static-page")).status).toBe(404);
    expect(await rawBucket.head("b/static-page/free")).toBeNull();
    expect((await availability("available", "on-1")).status).toBe(204);
    expect((await rawBucket.head("b/static-page"))!.customMetadata?.publicationId).toBe(second.publicationId);

    // Rollback to the first version rewrites the copy to that version.
    const rollback = await request(`${base}/rollback`, "POST", {
      publicationId: first.publicationId, expectedVersion: second.version, operationId: "back-1", idempotencyKey: "back-1" });
    expect(rollback.status, await rollback.clone().text()).toBe(200);
    expect((await rawBucket.head("b/static-page"))!.customMetadata?.publicationId).toBe(first.publicationId);

    // A slug change writes the new slug and keeps serving the old one, which is now an alias.
    const revision = (await rawDb.prepare("SELECT draft_revision AS r FROM business_pages WHERE id = 'static-page'").first<{ r: number }>())!.r;
    const rename = await request(`${base}/slug`, "POST", { slug: "static-renamed", expectedRevision: revision });
    expect(rename.status, await rename.clone().text()).toBe(200);
    expect(await (await rawBucket.get("b/static-renamed"))!.text()).toBe(html);
    expect(await rawBucket.head("b/static-page")).not.toBeNull();

    // A change whose refresh never ran (a crash) is repaired by the cron's queue drain.
    await rawBucket.delete("b/static-renamed");
    await rawDb.prepare("INSERT INTO static_page_sync (page_id, queued_at) VALUES ('static-page', '2026-01-01T00:00:00.000Z')").run();
    expect(await refreshQueuedStaticPages(env, 20)).toBe(1);
    expect(await rawBucket.head("b/static-renamed")).not.toBeNull();
    expect(await rawDb.prepare("SELECT COUNT(*) AS n FROM static_page_sync").first<{ n: number }>()).toEqual({ n: 0 });

    // Purge: only the page's own URLs, only when configured.
    const send = vi.fn(async () => new Response("{}", { status: 200 }));
    expect(await purgePublicUrls(env, ["/b/static-page"], send)).toBe(0);
    const configured = { ...env, PUBLIC_PROFILE_ORIGIN: "https://nextap.example", CACHE_PURGE_ZONE_ID: "a".repeat(32), CACHE_PURGE_API_TOKEN: "token" };
    expect(await purgePublicUrls(configured, ["/b/static-page", "/b/static-renamed"], send)).toBe(2);
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://api.cloudflare.com/client/v4/zones/${"a".repeat(32)}/purge_cache`);
    expect(JSON.parse(String(init.body))).toEqual({ files: ["https://nextap.example/b/static-page", "https://nextap.example/b/static-renamed"] });
    // A publish with purge configured purges exactly this page's slugs.
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 200 }));
    const purgeEnv = configured as unknown as Env;
    const revisionNow = (await rawDb.prepare("SELECT draft_revision AS r FROM business_pages WHERE id = 'static-page'").first<{ r: number }>())!.r;
    const third = await app.request(`${base}/publish`, { method: "POST", headers,
      body: JSON.stringify({ expectedDraftRevision: revisionNow, operationId: "static-3", idempotencyKey: "static-3" }) }, purgeEnv);
    expect(third.status, await third.clone().text()).toBe(200);
    const purges = fetchSpy.mock.calls.filter(([target]) => String(target).includes("/purge_cache"))
      .map(([, init]) => JSON.parse(String((init as RequestInit).body)) as { files: string[] });
    expect(purges).toContainEqual({ files: ["https://nextap.example/b/static-page", "https://nextap.example/b/static-page/free",
      "https://nextap.example/b/static-page/waiter", "https://nextap.example/b/static-renamed", "https://nextap.example/b/static-renamed/free",
      "https://nextap.example/b/static-renamed/waiter", "https://nextap.example/b/static-page/v", "https://nextap.example/b/static-renamed/v"] });
    expect(purges.flatMap((purge) => purge.files).every((file) => file.startsWith("https://nextap.example/"))).toBe(true);

    console.log(JSON.stringify({ publishCounts, republishCounts, staticViewCounts, workerViewCounts, htmlBytes: html.length }));

    // Language switch on (owner, Dec 15): publish also writes the page in the other language at b/<slug>/ar, each page links
    // to the other, the Arabic page uses the owner's Arabic text where given and the English text elsewhere.
    fetchSpy.mockClear();
    const draftRevision = (await rawDb.prepare("SELECT draft_revision AS r FROM business_pages WHERE id = 'static-page'").first<{ r: number }>())!.r;
    const bilingual = { ...profile, languageSwitch: true, i18n: { ar: { businessName: "ستاتيك" } },
      about: { heading: "About", body: "Static", i18n: { ar: { body: "نص عربي" } } } };
    expect((await request(`${base}/sections/profile-view`, "PUT", { expectedRevision: draftRevision, content: bilingual })).status).toBe(200);
    const fourth = await app.request(`${base}/publish`, { method: "POST", headers,
      body: JSON.stringify({ expectedDraftRevision: draftRevision + 1, operationId: "static-4", idempotencyKey: "static-4" }) }, purgeEnv);
    expect(fourth.status, await fourth.clone().text()).toBe(200);
    const english = await (await rawBucket.get("b/static-renamed"))!.text();
    const arabic = await (await rawBucket.get("b/static-renamed/ar"))!.text();
    expect(english).toContain('href="/b/static-renamed/ar#lang"');
    expect(english).not.toContain("نص عربي");
    expect(arabic).toContain('<html lang="ar" dir="rtl"');
    expect(arabic).toContain('href="/b/static-renamed#lang"');
    expect(arabic).toContain("نص عربي");
    expect(arabic).toContain("ستاتيك");
    expect(arabic).not.toContain('"i18n"');
    // Each page has its own version file beside it: the token its HTML carries, a few bytes, cached by the CDN and purged with the page.
    const version = async (key: string) => (await rawBucket.get(key))!.text();
    expect(await version("b/static-renamed/v")).toBe(pageVersionOf(english));
    expect(await version("b/static-renamed/ar/v")).toBe(pageVersionOf(arabic));
    expect(await version("b/static-renamed/v")).not.toBe(await version("b/static-renamed/ar/v"));
    expect((await rawBucket.head("b/static-renamed/ar/v"))!.size).toBeLessThanOrEqual(120);
    expect((await rawBucket.head("b/static-renamed/ar/v"))!.httpMetadata).toMatchObject({ cacheControl: "public, max-age=0, s-maxage=86400" });
    expect((await rawBucket.head("b/static-renamed/ar"))!.httpMetadata).toMatchObject({ contentType: "text/html; charset=utf-8" });
    expect(await rawBucket.head("b/static-renamed/en")).toBeNull();
    expect((await request("/b/static-renamed/ar")).status).toBe(200);
    const purged = fetchSpy.mock.calls.flatMap(([, init]) => (JSON.parse(String((init as RequestInit).body)) as { files: string[] }).files);
    expect(purged).toContain("https://nextap.example/b/static-renamed/ar");
    expect(purged).toEqual(expect.arrayContaining(["https://nextap.example/b/static-renamed/v", "https://nextap.example/b/static-renamed/ar/v"]));
    // Switch off again: the Arabic copy goes and the English page has no switch.
    const offRevision = (await rawDb.prepare("SELECT draft_revision AS r FROM business_pages WHERE id = 'static-page'").first<{ r: number }>())!.r;
    expect((await request(`${base}/sections/profile-view`, "PUT", { expectedRevision: offRevision, content: { ...bilingual, languageSwitch: false } })).status).toBe(200);
    expect((await request(`${base}/publish`, "POST", { expectedDraftRevision: offRevision + 1, operationId: "static-5", idempotencyKey: "static-5" })).status).toBe(200);
    expect(await rawBucket.head("b/static-renamed/ar")).toBeNull();
    expect(await rawBucket.head("b/static-renamed/ar/v")).toBeNull();
    expect(await (await rawBucket.get("b/static-renamed"))!.text()).not.toContain("site-lang");
    // Owner chose Arabic first (Dec 16): b/<slug> is the Arabic page, the English one moves to b/<slug>/en, and the
    // page's own English text shows there. Then Arabic only: one Arabic page, no switch, no English copy.
    const arFirstRevision = offRevision + 1;
    expect((await request(`${base}/sections/profile-view`, "PUT", { expectedRevision: arFirstRevision,
      content: { ...bilingual, languageSwitch: true, guestLanguage: "ar" } })).status).toBe(200);
    expect((await request(`${base}/publish`, "POST", { expectedDraftRevision: arFirstRevision + 1, operationId: "static-6", idempotencyKey: "static-6" })).status).toBe(200);
    const arabicFirst = await (await rawBucket.get("b/static-renamed"))!.text();
    const englishSecond = await (await rawBucket.get("b/static-renamed/en"))!.text();
    expect(arabicFirst).toContain('<html lang="ar" dir="rtl"');
    expect(arabicFirst).toContain("نص عربي");
    expect(arabicFirst).toContain('href="/b/static-renamed/en#lang"');
    expect(englishSecond).toContain('<html lang="en"');
    expect(englishSecond).not.toContain("نص عربي");
    expect(englishSecond).toContain('href="/b/static-renamed#lang"');
    expect(await rawBucket.head("b/static-renamed/ar")).toBeNull();
    expect(await version("b/static-renamed/en/v")).toBe(pageVersionOf(englishSecond));
    expect(await version("b/static-renamed/v")).toBe(pageVersionOf(arabicFirst));
    const arOnlyRevision = arFirstRevision + 1;
    expect((await request(`${base}/sections/profile-view`, "PUT", { expectedRevision: arOnlyRevision,
      content: { ...bilingual, languageSwitch: false, guestLanguage: "ar" } })).status).toBe(200);
    expect((await request(`${base}/publish`, "POST", { expectedDraftRevision: arOnlyRevision + 1, operationId: "static-7", idempotencyKey: "static-7" })).status).toBe(200);
    const arabicOnly = await (await rawBucket.get("b/static-renamed"))!.text();
    expect(arabicOnly).toContain('<html lang="ar" dir="rtl"');
    expect(arabicOnly).not.toContain("site-lang");
    expect(await rawBucket.head("b/static-renamed/en")).toBeNull();
    expect(await rawBucket.head("b/static-renamed/en/v")).toBeNull();
    expect((await request(`${base}/sections/profile-view`, "PUT", { expectedRevision: arOnlyRevision + 1,
      content: { ...bilingual, guestLanguage: "fr" } })).status).toBe(422);
    // A bad translation block is refused.
    const badRevision = arOnlyRevision + 1;
    expect((await request(`${base}/sections/profile-view`, "PUT", { expectedRevision: badRevision,
      content: { ...bilingual, i18n: { fr: { businessName: "x" } } } })).status).toBe(422);
  });
});
