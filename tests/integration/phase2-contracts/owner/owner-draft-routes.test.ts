import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../../../workers/phase1-foundation/src/index";
import type { Env } from "../../../../workers/phase1-foundation/src/env";
import { readOwnerHome } from "../../../../workers/phase1-foundation/src/domain/owner-home";
import type { SavedOrder } from "../../../../workers/phase1-foundation/src/domain/order-records";

const migrations = resolve("infra/cloudflare/d1/migrations");
const headers = { "content-type": "application/json", "x-local-test-owner": "owner-subject",
  "x-local-test-owner-email": "Owner@example.test", "x-owner-grant-revision": "3",
  "x-owner-service-revision": "2", "x-owner-assignment-revision": "4", "x-owner-module-revision": "5",
  "x-owner-page-grant-revision": "0" };

describe("owner draft page API", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase2-owner-drafts" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"],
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
      DB.prepare("INSERT INTO businesses(id,name,created_at,updated_at) VALUES('b','Business','now','now')"),
      DB.prepare("INSERT INTO business_pages(id,business_id,title,slug,language,created_at,updated_at) VALUES('p','b','Page','page','en','now','now')"),
      DB.prepare("INSERT INTO page_sections(id,page_id,section_kind,position,enabled,content_json,revision,updated_at) VALUES('s1','p','about',0,1,'{}',1,'now'),('s2','p','gallery',1,1,'[]',1,'now')"),
      DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES('oi','https://owner.cloudflareaccess.com','owner-subject','Owner@example.test','Owner@example.test','now','now')"),
      DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES('om','oi','b','owner',3,'now','now')"),
      DB.prepare("INSERT INTO owner_business_grant_state(business_id,revision,updated_at) VALUES('b',1,'now')"),
      DB.prepare("INSERT INTO owner_service_settings(business_id,enabled,grant_revision,updated_at) VALUES('b',1,2,'now')"),
      DB.prepare("INSERT INTO owner_page_assignment_state(page_id,revision,updated_at) VALUES('p',4,'now')"),
      DB.prepare("INSERT INTO owner_page_module_assignments(page_id,module_id,assigned,revision,updated_at) VALUES('p','profile',1,5,'now')"),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  it("discovers only mapped owner businesses and pages granted to collaborators", async () => {
    const path = "/owner/discovery";
    expect((await app.request(path, {}, env)).status).toBe(401);
    await env.DB.prepare("INSERT INTO business_pages(id,business_id,title,slug,page_kind,parent_page_id,language,created_at,updated_at) VALUES('ungranted','b','Hidden page','hidden','branch','p','en','now','now')").run();
    let response = await app.request(path, { headers }, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ isLocalDemoOwner: false, email: "Owner@example.test", displayName: null, businesses: [{ businessId: "b", name: "Business", membershipKind: "owner", fences: { grantRevision: 3, serviceRevision: 2 },
      pages: [{ pageId: "p", pageKind: "main", title: "Page", slug: "page", url: "/local/live/b/page", operatesInStore: false, businessTypePresetId: "general" },
        { pageId: "ungranted", pageKind: "branch", title: "Hidden page", slug: "hidden", url: "/local/live/b/hidden", operatesInStore: true, businessTypePresetId: "general" }] }] });

    await env.DB.batch([
      env.DB.prepare("INSERT INTO businesses(id,name,created_at,updated_at) VALUES('other','Other business','now','now')"),
      env.DB.prepare("INSERT INTO business_pages(id,business_id,title,slug,language,created_at,updated_at) VALUES('other-page','other','Secret page','secret','en','now','now')"),
      env.DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES('other-identity','https://owner.cloudflareaccess.com','other-subject','Other@example.test','Other@example.test','now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES('other-membership','other-identity','other','owner',1,'now','now')"),
    ]);
    await env.DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'").run();
    await env.DB.prepare("INSERT INTO owner_page_grants(membership_id,business_id,page_id,capability,revision,updated_at) VALUES('om','b','p','page:read',1,'now')").run();
    response = await app.request(path, { headers }, env);
    expect(await response.json()).toEqual({ isLocalDemoOwner: false, email: "Owner@example.test", displayName: null, businesses: [{ businessId: "b", name: "Business", membershipKind: "staff", fences: { grantRevision: 3, serviceRevision: 2, pageGrantRevisions: { p: 1 } },
      pages: [{ pageId: "p", pageKind: "main", title: "Page", slug: "page", url: "/local/live/b/page", operatesInStore: false, businessTypePresetId: "general", capabilities: ["page:read"] }] }] });

    await env.DB.prepare("UPDATE owner_memberships SET active=0 WHERE id='om'").run();
    response = await app.request(path, { headers }, env);
    expect(await response.json()).toEqual({ isLocalDemoOwner: false, email: "Owner@example.test", displayName: null, businesses: [] });
    await env.DB.prepare("UPDATE owner_memberships SET active=1 WHERE id='om'").run();
    await env.DB.prepare("UPDATE owner_service_settings SET enabled=0 WHERE business_id='b'").run();
    response = await app.request(path, { headers }, env);
    expect(await response.json()).toEqual({ isLocalDemoOwner: false, email: "Owner@example.test", displayName: null, businesses: [] });
  });

  it("answers Home's one read with counts only, and nothing a team member's grants do not allow", async () => {
    const path = "/owner/businesses/b/pages/p/home";
    expect((await app.request(path, {}, env)).status).toBe(401);
    const response = await app.request(path, { headers }, env);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    // A tier 1 page that was never published: no orders, no phones, nothing waiting.
    expect(await response.json()).toMatchObject({ live: false, unpublished: false, canPublish: true, staffPhone: null, today: null,
      soldOut: 0, planned: null, signups: 0, locked: ["catalog", "cashierRing", "loyalty"] });

    await env.DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'").run();
    await env.DB.prepare("INSERT INTO owner_page_grants(membership_id,business_id,page_id,capability,revision,updated_at) VALUES('om','b','p','page:read',1,'now')").run();
    const member = await app.request(path, { headers: { ...headers, "x-owner-page-grant-revision": "1" } }, env);
    expect(await member.json()).toMatchObject({ canPublish: false, staffPhone: null, today: null, planned: null, signups: null });
  });

  it("tells Home today's money, the waiting orders and whether a staff phone can ring", async () => {
    const snapshot = JSON.stringify({ draftRevision: 1, profile: { language: "en", contact: { whatsapp: "+201001234567" } } });
    await env.DB.batch([
      env.DB.prepare("UPDATE businesses SET plan_tier='T2',plan_pro=1 WHERE id='b'"),
      env.DB.prepare("INSERT INTO page_publications(id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at) VALUES('pub','p','b',1,?,'{}','k',?,0,'now','now')").bind(snapshot, "0".repeat(64)),
      env.DB.prepare("UPDATE business_pages SET published_publication_id='pub' WHERE id='p'"),
    ]);
    const now = new Date("2026-12-12T10:00:00Z");
    const order = (id: string, at: string, state: SavedOrder["state"]): SavedOrder => ({ id, at: Date.parse(at), state, kind: "pickup",
      sale: { table: "", items: [], prices: { subtotal: 900, service: 0, tax: 0, delivery: 0, total: 900, currency: "EGP" } } } as unknown as SavedOrder);
    const book = { history: async () => [order("1", "2026-12-12T09:00:00Z", "confirmed"), order("2", "2026-12-12T09:30:00Z", "waiting" as SavedOrder["state"]),
      order("3", "2026-12-10T09:00:00Z", "confirmed")] };
    const read = () => readOwnerHome(env.DB, book, { businessId: "b", pageId: "p", identityId: "oi", demoOwner: false, now });
    expect(await read()).toMatchObject({ live: true, staffPhone: "none", today: { orders: 2, waiting: 1, money: { EGP: 900 } } });

    await env.DB.prepare("INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at) VALUES('d','p','https://push.example/d','k','a','now','now')").run();
    expect((await read()).staffPhone).toBe("ready");

    // A team member who may not edit the page hears nothing about its orders or phones.
    await env.DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'").run();
    expect(await read()).toMatchObject({ staffPhone: null, today: null });
  });

  it("reads plan and image usage for the authenticated owner business only", async () => {
    const response = await app.request("/owner/businesses/b/plan-usage", { headers }, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ tier: 1, planTier: "T1", revision: 1, imageUsage: 0, imageLimit: 35,
      entitlements: { catalog: false, maxPageImages: 35 } });
    expect((await app.request("/owner/businesses/other/plan-usage", { headers }, env)).status).toBe(403);
  });

  it("reads a scoped draft, updates existing section content, hides and reorders sections with revision fencing", async () => {
    const base = "/owner/businesses/b/pages/p";
    const read = await app.request(`${base}/draft`, { headers }, env);
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ pageId: "p", draftRevision: 1, direction: "ltr",
      sections: [{ kind: "about", enabled: true }, { kind: "gallery", enabled: true }] });

    const save = await app.request(`${base}/sections/about`, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, content: { heading: "About us" } }) }, env);
    expect(save.status).toBe(200);
    expect(await save.json()).toEqual({ revision: 2 });
    const stale = await app.request(`${base}/sections/about`, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, content: { heading: "Overwrite" } }) }, env);
    expect(stale.status).toBe(409);

    const hidden = await app.request(`${base}/sections/gallery/visibility`, { method: "PATCH", headers,
      body: JSON.stringify({ expectedRevision: 2, enabled: false }) }, env);
    expect(hidden.status).toBe(200);
    const reordered = await app.request(`${base}/section-order`, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 3, sectionKinds: ["gallery", "about"] }) }, env);
    expect(reordered.status).toBe(200);
    expect((await (await app.request(`${base}/draft`, { headers }, env)).json())).toMatchObject({ draftRevision: 4,
      sections: [{ kind: "gallery", position: 0, enabled: false }, { kind: "about", position: 1, content: { heading: "About us" } }] });
  });

  it("rejects section reorder that drops or duplicates assigned sections", async () => {
    const response = await app.request("/owner/businesses/b/pages/p/section-order", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, sectionKinds: ["about", "about"] }) }, env);
    expect(response.status).toBe(400);
    expect(await env.DB.prepare("SELECT draft_revision FROM business_pages WHERE id='p'").first())
      .toMatchObject({ draft_revision: 1 });
  });

  it("validates quick-action columns in profile section JSON", async () => {
    await env.DB.prepare("INSERT INTO page_sections(id,page_id,section_kind,position,enabled,content_json,revision,updated_at) VALUES('profile-section','p','profile-view',2,1,'{}',1,'now')").run();
    const path = "/owner/businesses/b/pages/p/sections/profile-view";
    const invalid = await app.request(path, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, content: { quickActionsPerRow: 6 } }) }, env);
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: "invalid_request" });
    const valid = await app.request(path, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, content: { quickActionsPerRow: 2 } }) }, env);
    expect(valid.status).toBe(200);
    expect(await env.DB.prepare("SELECT json_extract(content_json,'$.quickActionsPerRow') AS columns FROM page_sections WHERE id='profile-section'").first())
      .toEqual({ columns: 2 });
  });

  it("replaces a collaborator page grant set with revision fencing, audit, and idempotent replay", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES('staff-identity','https://owner.cloudflareaccess.com','staff-subject','Staff@example.test','Staff@example.test','now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES('staff-membership','staff-identity','b','staff',1,'now','now')"),
    ]);
    const path = "/owner/businesses/b/collaborators/staff-membership/grants";
    const mutationHeaders = { ...headers, "x-expected-grant-revision": "1", "idempotency-key": "grant-change-1" };
    const body = JSON.stringify({ pageId: "p", expectedMembershipRevision: 1, capabilities: ["page:read", "page:edit"] });
    const response = await app.request(path, { method: "PUT", headers: mutationHeaders, body }, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ membershipId: "staff-membership", pageId: "p",
      capabilities: ["page:edit", "page:read"], membershipRevision: 2, grantRevision: 2 });
    expect(await env.DB.prepare("SELECT capability,active FROM owner_page_grants WHERE membership_id='staff-membership' ORDER BY capability").all())
      .toMatchObject({ results: [{ capability: "page:edit", active: 1 }, { capability: "page:read", active: 1 }] });
    expect(await env.DB.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id='b'").first())
      .toMatchObject({ revision: 2 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE operation='owner.collaborator-grants.b'").first())
      .toMatchObject({ count: 1 });
    const replay = await app.request(path, { method: "PUT", headers: mutationHeaders, body }, env);
    expect(await replay.json()).toMatchObject({ replayed: true, grantRevision: 2 });
    const stale = await app.request(path, { method: "PUT", headers: { ...mutationHeaders, "idempotency-key": "grant-change-2" }, body }, env);
    expect(stale.status).toBe(409);
    const unscoped = await app.request(path, { method: "PUT", headers: { ...headers, "x-expected-grant-revision": "2", "idempotency-key": "grant-change-3" },
      body: JSON.stringify({ pageId: "missing", expectedMembershipRevision: 2, capabilities: ["page:read"] }) }, env);
    expect(unscoped.status).toBe(404);
  });

  it("rolls back the first grant mutation when owner or revision guards fail", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES('guard-staff-identity','https://owner.cloudflareaccess.com','guard-staff-subject','GuardStaff@example.test','GuardStaff@example.test','now','now')"),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES('guard-staff-membership','guard-staff-identity','b','staff',1,'now','now')"),
    ]);
    const before = await env.DB.prepare("SELECT COUNT(*) AS count FROM owner_page_grants WHERE membership_id='guard-staff-membership'").first<{ count: number }>();
    const badOwner = await app.request("/owner/businesses/b/collaborators/guard-staff-membership/grants", {
      method: "PUT", headers: { ...headers, "x-local-test-owner": "not-owner", "x-expected-grant-revision": "1", "idempotency-key": "guard-unauthorized" },
      body: JSON.stringify({ pageId: "p", expectedMembershipRevision: 1, capabilities: ["page:read"] }),
    }, env);
    expect(badOwner.status).toBe(403);
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM owner_page_grants WHERE membership_id='guard-staff-membership'").first()).toEqual(before);
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM operation_receipts WHERE actor_id='oi' AND operation_id='owner.collaborator-grants.b'").first())
      .toMatchObject({ count: 0 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE entity_id='guard-staff-membership'").first())
      .toMatchObject({ count: 0 });

    const stale = await app.request("/owner/businesses/b/collaborators/guard-staff-membership/grants", {
      method: "PUT", headers: { ...headers, "x-expected-grant-revision": "99", "idempotency-key": "guard-stale" },
      body: JSON.stringify({ pageId: "p", expectedMembershipRevision: 1, capabilities: ["page:read"] }),
    }, env);
    expect(stale.status).toBe(409);
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM owner_page_grants WHERE membership_id='guard-staff-membership'").first()).toEqual(before);
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM operation_receipts WHERE actor_id='oi' AND operation_id='owner.collaborator-grants.b'").first())
      .toMatchObject({ count: 0 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE entity_id='guard-staff-membership'").first())
      .toMatchObject({ count: 0 });
  });

  it("lets the business owner configure an entitled, assigned Wi-Fi form only on its authorized page", async () => {
    const base = "/owner/businesses/b/pages/p/wifi-form";
    await env.DB.batch([
      env.DB.prepare("INSERT INTO business_feature_entitlements(business_id,feature_id,revision,enabled,updated_at) VALUES('b','wifi_leads',1,1,'now')"),
      env.DB.prepare("INSERT INTO owner_page_module_assignments(page_id,module_id,assigned,revision,updated_at) VALUES('p','wifi_leads',1,9,'now')"),
    ]);
    const saved = await app.request(base, { method: "PUT", headers: { ...headers, "x-owner-module-revision": "9",
      "x-owner-wifi-form-module-revision": "9" }, body: JSON.stringify({ expectedRevision: 0, enabled: true,
      retentionDays: 7, fields: [{ name: "email", type: "email", required: true, label: "Email" }] }) }, env);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ revision: 1, enabled: true });
    const read = await app.request(base, { headers: { ...headers, "x-owner-module-revision": "9",
      "x-owner-wifi-form-module-revision": "9" } }, env);
    expect(await read.json()).toMatchObject({ entitled: true, assigned: true, fields: [{ name: "email" }] });

    await env.DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'").run();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO owner_page_grants(membership_id,business_id,page_id,capability,revision,updated_at) VALUES('om','b','p','leads:read',1,'now')"),
      env.DB.prepare("INSERT INTO owner_page_grants(membership_id,business_id,page_id,capability,revision,updated_at) VALUES('om','b','p','page:read',1,'now')"),
    ]);
    const collaboratorHeaders = { ...headers, "x-owner-page-grant-revision": "1", "x-owner-module-revision": "9",
      "x-owner-wifi-form-module-revision": "9" };
    expect((await app.request("/owner/businesses/b/pages/p/leads", { headers: collaboratorHeaders }, env)).status).toBe(200);
    expect((await app.request(base, { method: "PUT", headers: collaboratorHeaders, body: JSON.stringify({ expectedRevision: 1, enabled: true,
      retentionDays: 7, fields: [] }) }, env)).status).toBe(403);
    expect((await app.request("/owner/businesses/other/pages/p/wifi-form", { headers: { ...headers, "x-owner-module-revision": "9",
      "x-owner-wifi-form-module-revision": "9" } }, env)).status).toBe(403);
    expect((await app.request("/owner/businesses/b/pages/missing/wifi-form", { headers: collaboratorHeaders }, env)).status).toBe(403);
  });

  it("denies Wi-Fi configuration when the independent business entitlement or page module is missing", async () => {
    const path = "/owner/businesses/b/pages/p/wifi-form";
    const wifiHeaders = { ...headers, "x-owner-module-revision": "9", "x-owner-wifi-form-module-revision": "9" };
    await env.DB.prepare("INSERT INTO owner_page_module_assignments(page_id,module_id,assigned,revision,updated_at) VALUES('p','wifi_leads',1,9,'now')").run();
    expect((await app.request(path, { headers: wifiHeaders }, env)).status).toBe(403);
    await env.DB.prepare("INSERT INTO business_feature_entitlements(business_id,feature_id,revision,enabled,updated_at) VALUES('b','wifi_leads',1,0,'now')").run();
    expect((await app.request(path, { headers: wifiHeaders }, env)).status).toBe(403);
    await env.DB.prepare("UPDATE business_feature_entitlements SET enabled=1 WHERE business_id='b' AND feature_id='wifi_leads'").run();
    await env.DB.prepare("UPDATE owner_page_module_assignments SET assigned=0 WHERE page_id='p' AND module_id='wifi_leads'").run();
    expect((await app.request(path, { headers: wifiHeaders }, env)).status).toBe(403);
  });

  it("filters Leads by form and inclusive UTC days, excludes expired rows, and exports the same scope", async () => {
    // days on the café's clock, as the route reads them: from 22:00 UTC a café in Cairo is already in the next one
    const cafeDay = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
    const today = cafeDay(Date.now()), yesterday = cafeDay(Date.now() - 86400000);
    const eightDaysAgo = new Date(Date.now() - 8 * 86400000).toISOString();
    const now = new Date().toISOString();
    const maliciousValues = JSON.stringify({ email: "a@example.test", equals: " \t=1+1", plus: "\n+SUM(1,1)",
      minus: " \u0000-CMD", at: "\r@SUM(1,1)", ordinary: "normal, \"quoted\"\nvalue" });
    await env.DB.batch([
      env.DB.prepare("INSERT INTO business_feature_entitlements(business_id,feature_id,revision,enabled,updated_at) VALUES('b','wifi_leads',1,1,'now')"),
      env.DB.prepare("INSERT INTO owner_page_module_assignments(page_id,module_id,assigned,revision,updated_at) VALUES('p','wifi_leads',1,9,'now')"),
      env.DB.prepare("INSERT INTO wifi_forms(id,page_id,revision,enabled,retention_days,fields_json,updated_at) VALUES('form-p','p',1,1,7,'[]','now')"),
      env.DB.prepare("INSERT INTO wifi_leads(id,page_id,form_id,idempotency_key,values_json,created_at,expires_at) VALUES('recent','p','form-p','i1',?,? ,?)").bind(maliciousValues, now, new Date(Date.now() + 86400000).toISOString()),
      env.DB.prepare("INSERT INTO wifi_leads(id,page_id,form_id,idempotency_key,values_json,created_at,expires_at) VALUES('old','p','form-p','i2','{\"email\":\"b@example.test\"}',? ,?)").bind(eightDaysAgo, new Date(Date.now() + 86400000).toISOString()),
      env.DB.prepare("INSERT INTO wifi_leads(id,page_id,form_id,idempotency_key,values_json,created_at,expires_at) VALUES('expired','p','form-p','i3','{\"email\":\"c@example.test\"}',? ,?)").bind(now, new Date(Date.now() - 1000).toISOString()),
    ]);
    const leadsHeaders = { ...headers, "x-owner-module-revision": "9" };
    const path = `/owner/businesses/b/pages/p/leads?formId=form-p&fromUtcDay=${yesterday}&throughUtcDay=${today}`;
    const response = await app.request(path, { headers: leadsHeaders }, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ pageId: "p", sources: [{ formId: "form-p", label: "Wi-Fi form" }],
      leads: [{ id: "recent", formId: "form-p" }] });
    const csv = await app.request(`/owner/businesses/b/pages/p/leads.csv?formId=form-p&fromUtcDay=${yesterday}&throughUtcDay=${today}`,
      { headers: leadsHeaders }, env);
    expect(csv.status).toBe(200);
    const bytes = new Uint8Array(await csv.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("recent");
    expect(text).toContain("\"' \t=1+1\"");
    expect(text).toContain("\"'\n+SUM(1,1)\"");
    expect(text).toContain("\"' \u0000-CMD\"");
    expect(text).toContain("\"'\r@SUM(1,1)\"");
    expect(text).toContain("\"normal, \"\"quoted\"\"\nvalue\"");
    expect(text).not.toContain("old");
    expect(text).not.toContain("expired");
    const invalidRange = await app.request(`/owner/businesses/b/pages/p/leads?fromUtcDay=${eightDaysAgo.slice(0, 10)}&throughUtcDay=${today}`,
      { headers: leadsHeaders }, env);
    expect(invalidRange.status).toBe(400);
  });

  it("does not resend or revoke an invitation from another business through this business URL", async () => {
    const foreignInvitation = "a".repeat(64);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO businesses(id,name,created_at,updated_at) VALUES('b2','Other','now','now')"),
      env.DB.prepare("INSERT INTO owner_business_grant_state(business_id,revision,updated_at) VALUES('b2',1,'now')"),
      env.DB.prepare(`INSERT INTO owner_invitations(token_digest,business_id,invited_email,invited_email_key,membership_kind,created_by,created_at,expires_at)
        VALUES(?,'b2','Person@example.test','Person@example.test','staff','oi','now',?)`)
        .bind(foreignInvitation, new Date(Date.now() + 86400000).toISOString()),
    ]);
    const mutationHeaders = { ...headers, "x-expected-grant-revision": "1", "idempotency-key": "cross-business-invite" };
    const beforeAudit = await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE entity_id=?").bind(foreignInvitation).first<{ count: number }>();
    const beforeReceipts = await env.DB.prepare("SELECT COUNT(*) AS count FROM operation_receipts WHERE actor_id='oi'").first<{ count: number }>();
    const resend = await app.request(`/owner/businesses/b/collaborator-invitations/${foreignInvitation}/resend`,
      { method: "POST", headers: mutationHeaders }, env);
    const revoke = await app.request(`/owner/businesses/b/collaborator-invitations/${foreignInvitation}`,
      { method: "DELETE", headers: { ...mutationHeaders, "idempotency-key": "cross-business-revoke" } }, env);
    expect(resend.status).toBe(404);
    expect(revoke.status).toBe(404);
    expect(await env.DB.prepare("SELECT revoked_at FROM owner_invitations WHERE token_digest=?").bind(foreignInvitation).first())
      .toMatchObject({ revoked_at: null });
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE entity_id=?").bind(foreignInvitation).first())
      .toEqual(beforeAudit);
    expect(await env.DB.prepare("SELECT COUNT(*) AS count FROM operation_receipts WHERE actor_id='oi'").first())
      .toEqual(beforeReceipts);
  });
});
