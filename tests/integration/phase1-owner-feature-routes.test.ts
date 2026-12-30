import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const ownerHeaders = {
  "content-type": "application/json",
  "x-local-test-owner": "owner-subject",
  "x-local-test-owner-email": "Owner@example.test",
  "x-owner-grant-revision": "3",
  "x-owner-service-revision": "2",
  "x-owner-assignment-revision": "4",
  "x-owner-module-revision": "6",
  "x-owner-page-grant-revision": "0",
};

describe("owner-facing feature routes", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-owner-feature-routes" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"],
      kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] };
    await DB.batch([
      DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('owner-business','Owner business','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('owner-page','owner-business','Owner page','owner-page','main','now','now')"),
      DB.prepare(`INSERT INTO page_sections(id,page_id,section_kind,position,enabled,content_json,revision,updated_at)
        VALUES ('owner-profile','owner-page','profile-view',0,1,?,1,'now')`).bind(JSON.stringify({
        ...northsideDemoProfile,
        contact: { ...northsideDemoProfile.contact, phone: "+201000000000", whatsapp: "https://wa.me/201000000000", vcard: "https://example.test/contact.vcf" },
        actions: { ...northsideDemoProfile.actions, directions: "https://maps.example.test", reviews: "https://reviews.example.test" },
        socialLinks: [{ href: "https://instagram.com/owner", label: "Instagram", icon: "/profile-assets/site/assets/icon-instagram.svg" }],
        branches: [{ name: "North", address: "", directionsHref: "https://maps.example.test/north" }],
        payments: [{ src: "", alt: "Instapay" }], vodafoneCash: { number: "01012345678" },
      })),
      DB.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at) VALUES ('owner-page',1,'now')"),
      DB.prepare("INSERT INTO catalog_categories(id,page_id,title_json,position) VALUES ('owner-drinks','owner-page',?,0)").bind(JSON.stringify({ en: "Drinks", ar: "مشروبات" })),
      DB.prepare(`INSERT INTO media_assets(id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
        VALUES ('owner-product-image','owner-business','owner-page','private','draft','private/owner-business/owner-page/image','image/webp',1,?,'now')`).bind("a".repeat(64)),
      DB.prepare(`INSERT INTO catalog_products(id,page_id,product_code,title_json,options_json,price_minor,visible,price_visible,position,image_asset_id)
        VALUES ('owner-product','owner-page','owner-product',?,'[]',100,1,1,0,'owner-product-image'),
          ('hidden-owner-product','owner-page','hidden-owner-product',?,'[]',100,0,1,1,NULL)`)
        .bind(JSON.stringify({ en: "Tea", ar: "شاي" }), JSON.stringify({ en: "Hidden", ar: "مخفي" })),
      DB.prepare("INSERT INTO catalog_product_categories(product_id,category_id,page_id,position) VALUES ('owner-product','owner-drinks','owner-page',0)"),
      DB.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='owner-business'"),
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('owner-identity','https://owner.cloudflareaccess.com','owner-subject','Owner@example.test','Owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('owner-membership','owner-identity','owner-business','owner',3,'now','now')`),
      DB.prepare("INSERT INTO owner_service_settings(business_id,enabled,grant_revision,updated_at) VALUES ('owner-business',1,2,'now')"),
      DB.prepare("INSERT INTO business_feature_entitlements(business_id,feature_id,revision,enabled,updated_at) VALUES ('owner-business','wifi_leads',1,1,'now')"),
      DB.prepare("INSERT INTO owner_page_assignment_state(page_id,revision,updated_at) VALUES ('owner-page',4,'now')"),
      ...[["profile", 5], ["analytics", 6], ["catalog", 7], ["wifi_leads", 8]].map(([module, revision]) =>
        DB.prepare(`INSERT INTO owner_page_module_assignments(page_id,module_id,assigned,revision,updated_at) VALUES ('owner-page',?,?,?,'now')`)
          .bind(module, 1, revision)),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  it("requires owner identity, business membership, module assignment, and fresh authorization revisions", async () => {
    const path = "/owner/businesses/owner-business/pages/owner-page/tracking";
    expect((await app.request(path, {}, env)).status).toBe(401);
    expect((await app.request(path, { headers: { "x-local-test-staff": "staff-subject" } }, env)).status).toBe(401);
    expect((await app.request("/owner/businesses/other-business/pages/owner-page/tracking", { headers: ownerHeaders }, env)).status).toBe(403);

    const staleModule = { ...ownerHeaders, "x-owner-module-revision": "5" };
    expect((await app.request(path, { headers: staleModule }, env)).status).toBe(403);
    const read = await app.request(path, { headers: ownerHeaders }, env);
    expect(read.status).toBe(200);
    expect(read.headers.get("x-owner-module-revision")).toBe("6");
    // Counting is automatic with Pro, so there is no selection to save.
    expect((await app.request(path, { method: "PUT", headers: ownerHeaders,
      body: JSON.stringify({ expectedRevision: 0, actions: ["whatsapp"], productIds: [] }) }, env)).status).toBe(404);
  });

  it("lets the business owner read Wi-Fi setup through the assigned wifi_leads module", async () => {
    const path = "/owner/businesses/owner-business/pages/owner-page/wifi-form";
    expect((await app.request(path, {}, env)).status).toBe(401);
    const response = await app.request(path, { headers: { ...ownerHeaders, "x-owner-wifi-form-module-revision": "8" } }, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ entitled: true, assigned: false, enabled: false });
  });

  it("serves a draft editor preview to the mapped owner without revision headers", async () => {
    await env.DB.prepare("UPDATE page_sections SET content_json=? WHERE page_id='owner-page' AND section_kind='profile-view'")
      .bind(JSON.stringify(northsideDemoProfile)).run();
    const path = "/owner/businesses/owner-business/pages/owner-page/preview";
    expect((await app.request(path, {}, env)).status).toBe(401);
    expect((await app.request("/owner/businesses/other-business/pages/owner-page/preview", { headers: ownerHeaders }, env)).status).toBe(403);
    const response = await app.request(path, { headers: { "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "Owner@example.test" } }, env);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const previewHtml = await response.text();
    expect(previewHtml).toContain('data-nextap-editor="true"');
    expect(previewHtml).toContain("/profile-assets/editor/editor-bridge.js");
    expect(previewHtml).toContain("/profile-assets/editor/editor-bridge.css");
    expect(previewHtml).not.toContain('id="preloader"');
  });

  it("serves the owner's Customer view: the draft rendered as the published page, with no editor parts", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO catalog_categories(id,page_id,title_json,position) VALUES ('owner-secret','owner-page',?,1)").bind(JSON.stringify({ en: "Secret shelf", ar: "رف سري" })),
      env.DB.prepare("INSERT INTO catalog_product_categories(product_id,category_id,page_id,position) VALUES ('hidden-owner-product','owner-secret','owner-page',0)"),
    ]);
    const path = "/owner/businesses/owner-business/pages/owner-page/preview?view=customer";
    expect((await app.request(path, {}, env)).status).toBe(401);
    expect((await app.request("/owner/businesses/other-business/pages/owner-page/preview?view=customer", { headers: ownerHeaders }, env)).status).toBe(403);
    const owner = { "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "Owner@example.test" };
    const response = await app.request(path, { headers: owner }, env);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const html = await response.text();
    // The customer page: intro, deferred first-view scripts and lazy loader, no editor bridge, pills or example content.
    expect(html).not.toContain("data-nextap-editor");
    expect(html).not.toContain("/profile-assets/editor/");
    expect(html).not.toContain("data-edit-section");
    expect(html).not.toContain("editor-cart-sample");
    expect(html).toContain('id="preloader"');
    expect(html).toContain('/profile-assets/site/lazy-loader.js" defer');
    // Unpublished draft content, with the catalog as publishing shapes it: hidden products and their only category are left out.
    expect(html).toContain("Tea");
    expect(html).not.toContain("hidden-owner-product");
    expect(html).not.toContain("Secret shelf");
    expect(html).toContain('"publicPageSlug":null');
    // The Edit view of the same draft still shows the hidden product and its category, so the owner can edit them.
    const edit = await (await app.request("/owner/businesses/owner-business/pages/owner-page/preview", { headers: owner }, env)).text();
    expect(edit).toContain('data-nextap-editor="true"');
    expect(edit).toContain("hidden-owner-product");
    expect(edit).toContain("Secret shelf");
  });

  it("shows guests the owner's chosen first language in the Customer view and counts menu names missing a language", async () => {
    await env.DB.prepare("UPDATE page_sections SET content_json=? WHERE page_id='owner-page' AND section_kind='profile-view'")
      .bind(JSON.stringify({ ...northsideDemoProfile, guestLanguage: "ar", i18n: { ar: { businessName: "نورث سايد" } } })).run();
    const owner = { "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "Owner@example.test" };
    const base = "/owner/businesses/owner-business/pages/owner-page";
    const customer = await (await app.request(`${base}/preview?view=customer`, { headers: owner }, env)).text();
    expect(customer).toContain('<html lang="ar" dir="rtl"');
    expect(customer).toContain("نورث سايد");
    expect(customer).not.toContain('"i18n"');
    // the Edit view stays in the language the page is written in, where the owner edits its own text
    const edit = await (await app.request(`${base}/preview`, { headers: owner }, env)).text();
    expect(edit).toContain('<html lang="en"');
    // one visible item and one category named only in English; the hidden item is not counted
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO catalog_products(id,page_id,product_code,title_json,options_json,price_minor,visible,price_visible,position,image_asset_id)
        VALUES ('english-only','owner-page','english-only',?,'[]',100,1,1,2,NULL),('hidden-english','owner-page','hidden-english',?,'[]',100,0,1,3,NULL)`)
        .bind(JSON.stringify({ en: "Coffee" }), JSON.stringify({ en: "Secret" })),
      env.DB.prepare("INSERT INTO catalog_categories(id,page_id,title_json,position) VALUES ('english-cat','owner-page',?,2)").bind(JSON.stringify({ en: "Hot" })),
    ]);
    const path = `${base}/catalog/language-gaps`;
    expect((await app.request(path, {}, env)).status).toBe(401);
    expect((await app.request("/owner/businesses/other-business/pages/owner-page/catalog/language-gaps", { headers: ownerHeaders }, env)).status).toBe(403);
    const gaps = await app.request(path, { headers: ownerHeaders }, env);
    expect(gaps.status).toBe(200);
    const counts = await gaps.json() as { products: { en: number; ar: number }; categories: { en: number; ar: number } };
    expect(counts).toEqual({ products: { en: 0, ar: 1 }, categories: { en: 0, ar: 1 } });
  });

  it("serves the draft catalog JSON only to its owner with the published catalog shape", async () => {
    const path = "/owner/businesses/owner-business/pages/owner-page/preview/catalog.json";
    expect((await app.request(path, {}, env)).status).toBe(401);
    expect((await app.request(path, { headers: ownerHeaders }, env)).status).toBe(200);
    expect((await app.request("/owner/businesses/other-business/pages/owner-page/preview/catalog.json", { headers: ownerHeaders }, env)).status).toBe(403);
    const response = await app.request(path, { headers: ownerHeaders }, env);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toMatchObject({ pageId: "owner-page", revision: 1,
      categories: [{ id: "owner-drinks", title: { en: "Drinks" } }], products: [{ id: "owner-product", title: { en: "Tea" }, categoryIds: ["owner-drinks"] }, { id: "hidden-owner-product", visible: false }] });
  });

  it("accepts distinct profile and analytics module revisions and rejects a stale module revision", async () => {
    const profileHeaders = { ...ownerHeaders, "x-owner-module-revision": "5" };
    const analyticsHeaders = { ...ownerHeaders, "x-owner-module-revision": "6" };
    const profile = await app.request("/owner/businesses/owner-business/pages/owner-page/draft", { headers: profileHeaders }, env);
    const reportPath = "/owner/businesses/owner-business/pages/owner-page/tracking/report?fromUtcDay=2026-01-01&throughUtcDay=2026-01-31";
    const analytics = await app.request(reportPath, { headers: analyticsHeaders }, env);
    const staleAnalytics = await app.request("/owner/businesses/owner-business/pages/owner-page/tracking/report", {
      headers: { ...analyticsHeaders, "x-owner-module-revision": "5" },
    }, env);

    expect(profile.status).toBe(200);
    expect(profile.headers.get("x-owner-module-revision")).toBe("5");
    expect(analytics.status).toBe(200);
    expect(analytics.headers.get("x-owner-module-revision")).toBe("6");
    // the owner app's "Last 30 days" asks for the café's own last 30 days; a bad count is refused
    const lastDays = await app.request("/owner/businesses/owner-business/pages/owner-page/tracking/report?lastDays=30", { headers: analyticsHeaders }, env);
    expect(lastDays.status).toBe(200);
    expect((await app.request("/owner/businesses/owner-business/pages/owner-page/tracking/report?lastDays=0", { headers: analyticsHeaders }, env)).status).toBe(400);
    expect(staleAnalytics.status).toBe(403);
    expect(await staleAnalytics.json()).toEqual({ error: "stale_revision" });
  });

  it("lists every counted button and item on a Pro page, and nothing without Pro", async () => {
    const path = "/owner/businesses/owner-business/pages/owner-page/tracking";
    expect(await (await app.request(path, { headers: ownerHeaders }, env)).json()).toEqual({ enabled: false, requiredTier: 1, requiredPro: true, groups: [] });
    await env.DB.prepare("UPDATE businesses SET plan_pro=1 WHERE id='owner-business'").run();
    const response = await app.request(path, { headers: ownerHeaders }, env);
    expect(response.status).toBe(200);
    const options = await response.json() as { enabled: boolean; requiredTier: number; groups: Array<{ id: string; options: Array<{ id: string; title?: { en: string }; category?: { en: string }; thumbnail?: { contentType: string } | null }> }> };
    expect(options).toMatchObject({ enabled: true, requiredTier: 1 });
    expect(options.groups.find(({ id }) => id === "contact")?.options.map(({ id }) => id)).toEqual(["phone", "whatsapp", "vcard"]);
    expect(options.groups.find(({ id }) => id === "location")?.options.map(({ id }) => id)).toContain("branch:0");
    expect(options.groups.find(({ id }) => id === "social")?.options.map(({ id }) => id)).toContain("social:instagram");
    expect(options.groups.find(({ id }) => id === "payments")?.options.map(({ id }) => id)).toContain("pay:instapay");
    expect(options.groups.find(({ id }) => id === "page")?.options.map(({ id }) => id)).toEqual(expect.arrayContaining(["reviews", "catalog"]));
    const products = options.groups.find(({ id }) => id === "products")?.options;
    expect(products).toHaveLength(1);
    expect(products?.[0]).toMatchObject({ id: "owner-product", title: { en: "Tea" }, category: { en: "Drinks" }, thumbnail: { contentType: "image/webp" } });
  });

  it("supports scoped URL requests and catalog definitions without granting direct slug changes", async () => {
    const profileHeaders = { ...ownerHeaders, "x-owner-module-revision": "5" };
    const urlRequest = await app.request("/owner/businesses/owner-business/pages/owner-page/slug-change-requests", {
      method: "POST", headers: profileHeaders, body: JSON.stringify({ proposedSlug: "new-owner-page", reason: "Rebranding" }),
    }, env);
    expect(urlRequest.status).toBe(201);
    expect(await env.DB.prepare("SELECT slug FROM business_pages WHERE id='owner-page'").first()).toMatchObject({ slug: "owner-page" });
    expect((await app.request("/owner/businesses/owner-business/pages/owner-page/slug-change-requests", { headers: profileHeaders }, env)).status).toBe(200);
    await env.DB.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('kept-owner-alias','owner-page','alias','now')").run();
    const reservedRequest = await app.request("/owner/businesses/owner-business/pages/owner-page/slug-change-requests", {
      method: "POST", headers: profileHeaders, body: JSON.stringify({ proposedSlug: "kept-owner-alias", reason: "Reuse an alias" }),
    }, env);
    expect(reservedRequest.status).toBe(409);
    expect(await reservedRequest.json()).toEqual({ error: "slug_reserved" });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM slug_change_requests WHERE proposed_slug='kept-owner-alias'").first()).toEqual({ n: 0 });
    expect((await app.request("/owner/businesses/owner-business/pages/owner-page/slug", { method: "POST", headers: profileHeaders,
      body: JSON.stringify({ slug: "changed-directly", expectedRevision: 1 }) }, env)).status).toBe(404);

    const catalogHeaders = { ...ownerHeaders, "x-owner-module-revision": "7" };
    const group = await app.request("/owner/businesses/owner-business/pages/owner-page/catalog/option-groups/size", {
      method: "PUT", headers: catalogHeaders,
      body: JSON.stringify({ name: "Size", options: [{ value: "small", label: { en: "Small", ar: "صغير" } }] }),
    }, env);
    expect(group.status).toBe(204);
    const field = await app.request("/owner/businesses/owner-business/pages/owner-page/catalog/custom-fields/size-field", {
      method: "PUT", headers: catalogHeaders,
      body: JSON.stringify({ fieldKey: "size", label: { en: "Size", ar: "المقاس" }, valueType: "select", optionGroupId: "size", required: false }),
    }, env);
    expect(field.status).toBe(204);
    const definitions = await app.request("/owner/businesses/owner-business/pages/owner-page/catalog/definitions", { headers: catalogHeaders }, env);
    expect(await definitions.json()).toMatchObject({
      optionGroups: [{ id: "size", options: [{ value: "small" }] }],
      customFields: [{ id: "size-field", fieldKey: "size", optionGroupId: "size", required: false }],
    });
  });

  it("keeps owner lead reads, exports, deletes, and audit records within the authorized page", async () => {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO wifi_forms(id,page_id,enabled,retention_days,fields_json,updated_at)
        VALUES ('owner-form','owner-page',1,7,'[{"name":"email","type":"email","required":true,"label":"Email"}]','now')`),
      env.DB.prepare("INSERT INTO page_feature_assignments(page_id,feature_id,assigned,updated_at) VALUES ('owner-page','wifi_leads',1,'now')"),
      env.DB.prepare(`INSERT INTO wifi_leads(id,page_id,form_id,idempotency_key,values_json,created_at,expires_at)
        VALUES ('owner-lead','owner-page','owner-form','owner-key','{"email":"private@example.test"}','now','2099-01-01')`),
    ]);
    const leadHeaders = { ...ownerHeaders, "x-owner-module-revision": "8" };
    const listed = await app.request("/owner/businesses/owner-business/pages/owner-page/leads", { headers: leadHeaders }, env);
    expect(await listed.json()).toMatchObject({ leads: [{ id: "owner-lead", values: { email: "private@example.test" } }] });
    const exported = await app.request("/owner/businesses/owner-business/pages/owner-page/leads.csv", { headers: leadHeaders }, env);
    expect(await exported.text()).toContain("private@example.test");
    const deleted = await app.request("/owner/businesses/owner-business/pages/owner-page/leads/owner-lead", {
      method: "DELETE", headers: leadHeaders,
    }, env);
    expect(deleted.status).toBe(204);
    const audits = await env.DB.prepare(`SELECT actor_id,operation,metadata_json FROM audit_events WHERE entity_type='wifi_lead_access' ORDER BY operation`)
      .all<{ actor_id: string; operation: string; metadata_json: string }>();
    expect(audits.results).toHaveLength(3);
    expect(audits.results?.every((row) => row.actor_id === "owner-identity")).toBe(true);
    expect(JSON.stringify(audits.results)).not.toContain("private@example.test");
  });
});
