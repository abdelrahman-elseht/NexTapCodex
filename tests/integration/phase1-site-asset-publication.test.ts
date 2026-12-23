// A publish names the page's site CSS, JS, fonts and icons by content hash, stores those files in R2 once, and an older
// version keeps loading its own files after the site files change (publication-site-assets.ts).
import { readFile, readdir } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const profile = {
  language: "en", direction: "ltr", brandName: "Synthetic", businessName: "Synthetic",
  logo: { src: "logo.svg", alt: "Synthetic" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Synthetic" }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Synthetic" },
};
const publicFolder = new URL("../../workers/phase1-foundation/public", import.meta.url);

describe("content-hashed site files at publication", () => {
  let runtime: Miniflare | undefined;
  afterEach(async () => runtime?.dispose());

  it("publishes hashed names, stores each file once, and keeps an old version's files after a change", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "site-asset-publication" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await runtime.getD1Database("DB");
    for (const name of (await readdir("infra/cloudflare/d1/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
      const source = await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8");
      for (const statement of source.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    // The deployed site folder, with one file that a later deploy changes.
    let shellEdit = "";
    const assetReads: string[] = [];
    const ASSETS = { fetch: async (input: string) => {
      const path = new URL(input).pathname;
      assetReads.push(path);
      try {
        const bytes = await readFile(new URL(`.${path}`, `${publicFolder.href}/`));
        return new Response(path.endsWith("/site/shell.js") ? `${bytes.toString("utf8")}${shellEdit}` : bytes);
      } catch { return new Response("missing", { status: 404 }); }
    } };
    const PUBLIC_OUTPUT = await runtime.getR2Bucket("PUBLIC_OUTPUT");
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT, PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"), ASSETS,
    } as unknown as Env;
    const request = (path: string, method = "GET", body?: unknown) => app.request(path, {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, env);

    expect((await request("/admin/businesses", "POST", { businessId: "asset-business", name: "Asset business", imagePlanTier: "T2" })).status).toBe(201);
    await request("/admin/businesses/asset-business/pages", "POST", {
      pageId: "asset-page", title: "Asset page", slug: "asset-page", language: "en", templateId: "profile-default", initialProfile: profile,
    });
    const publish = async (revision: number, id: string) => {
      const response = await request("/admin/businesses/asset-business/pages/asset-page/publish", "POST", {
        expectedDraftRevision: revision, operationId: id, idempotencyKey: id,
      });
      expect(response.status).toBe(200);
      const result = await response.json() as { htmlKey: string; manifestKey: string };
      const html = await (await PUBLIC_OUTPUT.get(result.htmlKey))!.text();
      const manifest = JSON.parse(await (await PUBLIC_OUTPUT.get(result.manifestKey))!.text()) as { artifacts: Array<{ key: string; sha256: string; byteLength: number }> };
      return { html, manifest };
    };
    const siteRefs = (html: string) => [...html.matchAll(/\b(?:src|href)="(\/profile-assets\/site\/[^"]+\.(?:css|js|woff2))"/g)].map((match) => match[1] ?? "");
    const shellOf = (html: string) => /src="(\/profile-assets\/site\/shell\.[a-f0-9]{16}\.js)"/.exec(html)?.[1];

    const first = await publish(1, "publish-assets-1");
    const refs = siteRefs(first.html);
    expect(refs.length).toBeGreaterThan(5);
    expect(refs.every((path) => /\.[a-f0-9]{16}\.(?:css|js|woff2)$/.test(path))).toBe(true);
    expect(first.html).toContain('id="nextap-asset-map"');
    for (const path of refs) {
      expect(first.manifest.artifacts.some((artifact) => artifact.key === path.slice(1)), path).toBe(true);
      const served = await request(path);
      expect(served.status, path).toBe(200);
      expect(served.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    }
    // site.css is written into the page; its hashed file is still stored and served with the right type
    expect(first.html).toContain("<style data-site-sheet>");
    const sheetKey = first.manifest.artifacts.find((artifact) => /^profile-assets\/site\/site\.[a-f0-9]{16}\.css$/.test(artifact.key))?.key;
    expect(sheetKey).toBeDefined();
    const css = await request(`/${sheetKey}`);
    expect(css.headers.get("content-type")).toBe("text/css; charset=utf-8");
    // A stored file is never written twice (writeAndVerify only puts a missing key).
    const listed = async () => (await PUBLIC_OUTPUT.list({ prefix: "profile-assets/" })).objects.map((object) => object.key).sort();
    const keysAfterFirst = await listed();

    const second = await publish(1, "publish-assets-2");
    expect(siteRefs(second.html)).toEqual(refs);
    expect(await listed()).toEqual(keysAfterFirst);

    // A deploy changes shell.js: the next version gets a new name and the old version's file is still served.
    shellEdit = "\n/* next deploy */";
    const third = await publish(1, "publish-assets-3");
    expect(shellOf(third.html)).not.toBe(shellOf(first.html));
    const oldShell = await request(shellOf(first.html)!);
    expect(oldShell.status).toBe(200);
    expect(await oldShell.text()).not.toContain("next deploy");
    expect(await (await request(shellOf(third.html)!)).text()).toContain("next deploy");
    expect((await listed()).length).toBe(keysAfterFirst.length + 1);
    expect(assetReads.length).toBeGreaterThan(0);
  });
});
