import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

const migrationsDirectory = resolve("infra/cloudflare/d1/migrations");
const authHeaders = { "content-type": "application/json", "x-local-test-staff": "tracking-render-admin" };
const profile = {
  language: "en", direction: "ltr", brandName: "Tracking fixture", businessName: "Tracking fixture",
  logo: { src: "/logo.svg", alt: "Tracking fixture" }, cover: { src: "/cover.webp", alt: "Fixture cover" },
  location: "Toronto", openStatus: "Open", rating: "5.0", contact: { phone: "+14165550148", whatsapp: "https://wa.me/14165550148" },
  actions: { directions: "https://maps.example.test/fixture" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "A tracking render fixture." }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "/logo.svg", alt: "Tracking fixture" },
};

describe("profile tracking render metadata", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "profile-tracking-render" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await miniflare.getD1Database("DB");
    const migrationNames = (await readdir(migrationsDirectory)).filter((name) => name.endsWith(".sql")).sort();
    for (const name of migrationNames) {
      const migration = (await readFile(join(migrationsDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('tracking-render-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT"),
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA"), LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE"),
      ASSETS: { fetch: async () => new Response("asset not found", { status: 404 }) },
    } as unknown as Env;
  });

  afterEach(async () => { await miniflare?.dispose(); });

  it("marks every button with the stable page ID with Pro, and adds nothing without it", async () => {
    const business = await app.request("/admin/businesses", {
      method: "POST", headers: authHeaders,
      body: JSON.stringify({ businessId: "tracking-render-business", name: "Tracking fixture", imagePlanTier: "T1" }),
    }, env);
    expect(business.status).toBe(201);
    const page = await app.request("/admin/businesses/tracking-render-business/pages", {
      method: "POST", headers: authHeaders,
      body: JSON.stringify({ pageId: "stable-page-id-42", title: "Tracking Profile", slug: "friendly-profile-slug",
        language: "en", templateId: "profile-default", initialProfile: profile }),
    }, env);
    expect(page.status).toBe(201);
    // Tier 1: no counted buttons and no tap counter.
    const plain = await (await app.request("/local/preview/stable-page-id-42", { headers: authHeaders }, env)).text();
    expect(plain).not.toContain("data-analytics-action=");
    expect(plain).not.toContain('<script data-p="');
    await env.DB.prepare("UPDATE businesses SET plan_tier='T2',plan_pro=1 WHERE id='tracking-render-business'").run();

    const preview = await app.request("/local/preview/stable-page-id-42", { headers: authHeaders }, env);
    expect(preview.status).toBe(200);
    const previewHtml = await preview.text();

    const publish = await app.request("/admin/businesses/tracking-render-business/pages/stable-page-id-42/publish", {
      method: "POST", headers: authHeaders,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "tracking-render-publication", idempotencyKey: "tracking-render-publication" }),
    }, env);
    expect(publish.status).toBe(200);
    const result = await publish.json() as { htmlKey: string };
    const object = await env.PUBLIC_OUTPUT.get(result.htmlKey);
    expect(object).not.toBeNull();
    const publishedHtml = await object!.text();

    for (const html of [previewHtml, publishedHtml]) {
      expect(html).toContain('data-analytics-page-id="stable-page-id-42"');
      expect(html).not.toContain('data-analytics-page-id="friendly-profile-slug"');
      const actions = [...new Set((html.match(/data-analytics-action="(?:phone|whatsapp|directions)"/g) ?? [])
        .map((action) => action.slice('data-analytics-action="'.length, -1)))];
      expect(actions.sort()).toEqual(["directions", "phone", "whatsapp"]);
    }
    // The tap counter's beacon: on the published page, with the stable page ID.
    expect(publishedHtml).toContain('<script data-p="stable-page-id-42">');
    expect(publishedHtml.match(/data-analytics-action="(?:phone|whatsapp|directions)"/g))
      .toEqual(previewHtml.match(/data-analytics-action="(?:phone|whatsapp|directions)"/g));
  });
});
