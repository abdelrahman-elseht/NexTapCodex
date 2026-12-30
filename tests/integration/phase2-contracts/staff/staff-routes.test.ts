import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../../../workers/phase1-foundation/src/index";
import type { Env } from "../../../../workers/phase1-foundation/src/env";

const migrationsDirectory = resolve("infra/cloudflare/d1/migrations");
const adminHeaders = { "content-type": "application/json", "x-local-test-staff": "staff-admin" };

describe("Phase 2 staff routes", () => {
  let runtime: Miniflare;
  let env: Env;

  beforeEach(async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase2-staff" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await runtime.getD1Database("DB");
    for (const name of (await readdir(migrationsDirectory)).filter((entry) => entry.endsWith(".sql")).sort()) {
      const migration = (await readFile(join(migrationsDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities(subject,role,active,created_at,updated_at)
      VALUES ('staff-admin','administrator',1,'2026-12-01T00:00:00Z','2026-12-01T00:00:00Z'),
      ('staff-auditor','auditor',1,'2026-12-01T00:00:00Z','2026-12-01T00:00:00Z'),
      ('staff-editor','editor',1,'2026-12-01T00:00:00Z','2026-12-01T00:00:00Z'),
      ('test-admin','administrator',1,'2026-12-01T00:00:00Z','2026-12-01T00:00:00Z')`).run();
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", OWNER_ACCESS_ISSUER: "https://nextap.cloudflareaccess.com", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await runtime.getR2Bucket("PUBLIC_OUTPUT"), PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"), ASSETS: { fetch: async () => new Response(null, { status: 404 }) } } as unknown as Env;
    await DB.prepare(`INSERT INTO businesses(id,name,status,image_plan_tier,plan_tier,created_at,updated_at)
      VALUES ('staff-biz','Synthetic Coffee','active','T1','T1','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z'),
      ('other-biz','Other Business','active','T1','T1','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z')`).run();
    await DB.prepare(`INSERT INTO staff_business_grants(subject,business_id,granted_by,created_at)
      VALUES ('staff-admin','staff-biz','staff-admin','2026-12-01T00:00:00Z'),
      ('staff-auditor','staff-biz','staff-admin','2026-12-01T00:00:00Z'),
      ('staff-editor','staff-biz','staff-admin','2026-12-01T00:00:00Z')`).run();
    await DB.prepare(`INSERT INTO business_pages(id,business_id,parent_page_id,page_kind,title,slug,language,template_id,created_at,updated_at)
      VALUES ('staff-main','staff-biz',NULL,'main','Main Page','staff-main','en','profile-default','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z'),
      ('staff-branch','staff-biz','staff-main','branch','Branch One','staff-branch','en','profile-default','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z'),
      ('other-main','other-biz',NULL,'main','Other Main','other-main','en','profile-default','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z')`).run();
    await DB.prepare(`INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES
      ('staff-main','staff-main','canonical','2026-12-01T00:00:00Z'),
      ('staff-branch','staff-branch','canonical','2026-12-01T00:00:00Z'),
      ('other-main','other-main','canonical','2026-12-01T00:00:00Z')`).run();
    await DB.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      VALUES ('audit-1','staff-admin','page.create','staff-biz','page','staff-main','succeeded','{}','2026-12-01T00:00:00Z')`).run();
    await DB.prepare(`INSERT INTO wifi_forms(id,page_id,revision,enabled,retention_days,fields_json,updated_at)
      VALUES ('staff-form','staff-main',1,1,7,'[{"name":"email","type":"email","required":true,"label":"Email"}]','2026-12-01T00:00:00Z')`).run();
    await DB.prepare(`INSERT INTO wifi_leads(id,page_id,form_id,idempotency_key,values_json,created_at,expires_at)
      VALUES ('lead-in-range','staff-main','staff-form','lead-key-1','{"email":"visitor@example.test"}','2026-12-02T10:00:00Z','2099-12-09T10:00:00Z'),
      ('lead-out-of-range','staff-main','staff-form','lead-key-2','{"email":"other@example.test"}','2026-12-04T10:00:00Z','2026-12-11T10:00:00Z')`).run();
    await DB.prepare(`INSERT INTO wifi_leads(id,page_id,form_id,idempotency_key,values_json,created_at,expires_at)
      VALUES ('lead-formula','staff-main','staff-form','lead-key-formula','{"email":"visitor@example.test","note":"\\t=2+2 visitor"}','2026-12-02T11:00:00Z','2099-12-09T11:00:00Z')`).run();
  });

  afterEach(async () => runtime?.dispose());

  it("flags a page whose draft is ahead of its published page, and clears it after a publish", async () => {
    const flags = async () => Object.fromEntries(((await (await app.request("/admin/businesses/staff-biz/overview", { headers: adminHeaders }, env)).json()) as
      { pages: Array<{ pageId: string; hasUnpublishedChanges: boolean }> }).pages.map((page) => [page.pageId, page.hasUnpublishedChanges]));
    const db = env.DB;
    await db.prepare("INSERT INTO page_sections(id,page_id,section_kind,position,enabled,content_json,revision,updated_at) VALUES('s-main','staff-main','profile-view',0,1,'{\"v\":1}',1,'now')").run();
    expect(await flags()).toMatchObject({ "staff-main": false, "staff-branch": false });
    // The owner's Publish: live pointer set, the published content kept beside the draft.
    await db.prepare(`INSERT INTO page_publications(id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
      VALUES ('pub-1','staff-main','staff-biz',1,'{"draftRevision":1}','{}','k','${"a".repeat(64)}',1,'now','now')`).run();
    await db.prepare("UPDATE business_pages SET published_publication_id='pub-1',publication_version=1 WHERE id='staff-main'").run();
    await db.prepare("UPDATE page_sections SET published_content_json=content_json WHERE page_id='staff-main'").run();
    expect(await flags()).toMatchObject({ "staff-main": false });
    // The owner saves a draft after the publish.
    await db.prepare("UPDATE page_sections SET content_json='{\"v\":2}',revision=2 WHERE page_id='staff-main'").run();
    await db.prepare("UPDATE business_pages SET draft_revision=2 WHERE id='staff-main'").run();
    expect(await flags()).toMatchObject({ "staff-main": true, "staff-branch": false });
    // A tier change republishes the live content: the pointer moves, the owner's published content does not.
    await db.prepare(`INSERT INTO page_publications(id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
      VALUES ('pub-2','staff-main','staff-biz',2,'{"draftRevision":2}','{}','k2','${"b".repeat(64)}',1,'now','now')`).run();
    await db.prepare("UPDATE business_pages SET published_publication_id='pub-2',publication_version=2 WHERE id='staff-main'").run();
    expect(await flags()).toMatchObject({ "staff-main": true });
    // The owner publishes the draft.
    await db.prepare("UPDATE page_sections SET published_content_json=content_json WHERE page_id='staff-main'").run();
    expect(await flags()).toMatchObject({ "staff-main": false });
    // A page published before the live content was kept falls back to comparing revisions.
    await db.prepare("UPDATE page_sections SET published_content_json=NULL WHERE page_id='staff-main'").run();
    expect(await flags()).toMatchObject({ "staff-main": false });
    await db.prepare("UPDATE business_pages SET draft_revision=3 WHERE id='staff-main'").run();
    expect(await flags()).toMatchObject({ "staff-main": true });
  });

  it("lists only granted businesses and returns business-scoped overview and audit", async () => {
    const unauthenticated = await app.request("/admin/businesses/staff-biz/brand", {}, env);
    expect(unauthenticated.status).toBe(401);
    const directory = await app.request("/admin/businesses?search=synthetic", { headers: adminHeaders }, env);
    expect(directory.status).toBe(200);
    expect(await directory.json()).toMatchObject({ businesses: [{ businessId: "staff-biz", branchCount: 1 }] });
    const overview = await app.request("/admin/businesses/staff-biz/overview", { headers: adminHeaders }, env);
    expect(overview.status).toBe(200);
    expect(await overview.json()).toMatchObject({ pages: [{ pageId: "staff-main" }, { pageId: "staff-branch" }], recentActivity: [{ id: "audit-1" }] });
    const crossBusiness = await app.request("/admin/businesses/other-biz/overview", { headers: adminHeaders }, env);
    expect(crossBusiness.status).toBe(403);
    const crossBusinessBrand = await app.request("/admin/businesses/other-biz/brand", { headers: adminHeaders }, env);
    expect(crossBusinessBrand.status).toBe(403);
    const audit = await app.request("/admin/businesses/staff-biz/audit?search=page.create", { headers: adminHeaders }, env);
    expect(await audit.json()).toMatchObject({ events: [{ operation: "page.create" }] });
    const recovery = await app.request("/admin/businesses/staff-biz/recovery", { headers: adminHeaders }, env);
    expect(recovery.status).toBe(200);
    expect(await recovery.json()).toMatchObject({ publicationCandidates: [], publications: [], pendingCatalogRepairs: [] });
    const recoveryAudit = await env.DB.prepare("SELECT 1 AS found FROM audit_events WHERE operation='staff.recovery.read'").first<{ found: number }>();
    expect(recoveryAudit?.found).toBe(1);
  });

  it("lets the local staff test identity create a business visible to the synthetic local owner", async () => {
    const denied = await app.request("/admin/businesses", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ businessId: "local-created", name: "Local Created", imagePlanTier: "T1" }) }, env);
    expect(denied.status).toBe(401);

    const ordinaryCreation = await app.request("/admin/businesses", { method: "POST", headers: adminHeaders,
      body: JSON.stringify({ businessId: "staff-created", name: "Staff Created", imagePlanTier: "T1" }) }, env);
    expect(ordinaryCreation.status).toBe(201);
    const ordinaryMembership = await env.DB.prepare(`SELECT 1 AS found FROM owner_memberships m
      JOIN businesses b ON b.id=m.business_id WHERE b.id='staff-created'`).first();
    expect(ordinaryMembership).toBeNull();

    const localStaffHeaders = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
    const created = await app.request("/admin/businesses", { method: "POST", headers: localStaffHeaders,
      body: JSON.stringify({ businessId: "local-created", name: "Local Created", imagePlanTier: "T1" }) }, env);
    expect(created.status).toBe(201);
    const pageCreated = await app.request("/admin/businesses/local-created/pages", { method: "POST", headers: localStaffHeaders,
      body: JSON.stringify({ pageId: "local-created-main", title: "Local Created", slug: "local-created", language: "en",
        templateId: "profile-default", initialProfile: { businessName: "Local Created" } }) }, env);
    expect(pageCreated.status).toBe(201);

    const discovery = await app.request("/owner/discovery", { headers: {
      "x-local-test-owner": "local-browser-owner", "x-local-test-owner-email": "owner@example.test",
    } }, env);
    expect(discovery.status).toBe(200);
    expect(await discovery.json()).toMatchObject({ businesses: [{ businessId: "local-created", membershipKind: "owner",
      pages: [{ pageId: "local-created-main", slug: "local-created" }] }] });

    env.APP_ENV = "production";
    expect((await app.request("/admin/businesses", { headers: localStaffHeaders }, env)).status).toBe(401);
    expect((await app.request("/owner/discovery", { headers: {
      "x-local-test-owner": "local-browser-owner", "x-local-test-owner-email": "owner@example.test",
    } }, env)).status).toBe(401);
  });

  it("allows canonical rename only through the explicit staff slug capability", async () => {
    const headers = { ...adminHeaders, "content-type": "application/json" };
    const noCapability = await app.request("/admin/businesses/staff-biz/pages/staff-main/slug", {
      method: "POST", headers, body: JSON.stringify({ slug: "renamed", expectedRevision: 1 }),
    }, env);
    expect(noCapability.status).toBe(403);
    await env.DB.prepare("INSERT INTO staff_slug_capabilities(subject,granted_by,granted_at) VALUES ('staff-admin','staff-admin','2026-12-01T00:00:00Z')").run();
    const renamed = await app.request("/admin/businesses/staff-biz/pages/staff-main/slug", {
      method: "POST", headers, body: JSON.stringify({ slug: "renamed", expectedRevision: 1 }),
    }, env);
    expect(renamed.status).toBe(200);
    expect(await renamed.json()).toEqual({ ok: true });
    const alias = await env.DB.prepare("SELECT kind FROM slug_registry WHERE slug='staff-main'").first<{ kind: string }>();
    expect(alias?.kind).toBe("alias");
  });

  it("atomically approves a slug request with alias, page, request state and audit", async () => {
    await env.DB.prepare("INSERT INTO staff_slug_capabilities(subject,granted_by,granted_at) VALUES ('staff-admin','staff-admin','2026-12-01T00:00:00Z')").run();
    await env.DB.prepare(`INSERT INTO slug_change_requests(id,page_id,business_id,requester_id,proposed_slug,reason,created_at)
      VALUES ('slug-request-ok','staff-main','staff-biz','owner-1','approved-name','Requested by owner','2026-12-01T00:00:00Z')`).run();
    const result = await app.request("/admin/businesses/staff-biz/slug-change-requests/slug-request-ok/decision", {
      method: "POST", headers: adminHeaders,
      body: JSON.stringify({ decision: "approved", reason: "Verified business identity", expectedRevision: 1 }),
    }, env);
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ id: "slug-request-ok", status: "approved" });
    const page = await env.DB.prepare("SELECT slug,draft_revision AS revision FROM business_pages WHERE id='staff-main'")
      .first<{ slug: string; revision: number }>();
    expect(page).toEqual({ slug: "approved-name", revision: 2 });
    const request = await env.DB.prepare("SELECT status FROM slug_change_requests WHERE id='slug-request-ok'").first<{ status: string }>();
    expect(request?.status).toBe("approved");
    const alias = await env.DB.prepare("SELECT kind FROM slug_registry WHERE slug='staff-main'").first<{ kind: string }>();
    expect(alias?.kind).toBe("alias");
    const audit = await env.DB.prepare("SELECT 1 AS found FROM audit_events WHERE operation='page.slug.approved' AND entity_id='slug-request-ok'").first<{ found: number }>();
    expect(audit?.found).toBe(1);
  });

  it("keeps the slug request pending when approval conflicts with a reserved canonical URL", async () => {
    await env.DB.prepare("INSERT INTO staff_slug_capabilities(subject,granted_by,granted_at) VALUES ('staff-admin','staff-admin','2026-12-01T00:00:00Z')").run();
    await env.DB.prepare(`INSERT INTO slug_change_requests(id,page_id,business_id,requester_id,proposed_slug,reason,created_at)
      VALUES ('slug-request-conflict','staff-main','staff-biz','owner-1','other-main','Requested by owner','2026-12-01T00:00:00Z')`).run();
    const result = await app.request("/admin/businesses/staff-biz/slug-change-requests/slug-request-conflict/decision", {
      method: "POST", headers: adminHeaders,
      body: JSON.stringify({ decision: "approved", reason: "Verified business identity", expectedRevision: 1 }),
    }, env);
    expect(result.status).toBe(409);
    const page = await env.DB.prepare("SELECT slug,draft_revision AS revision FROM business_pages WHERE id='staff-main'")
      .first<{ slug: string; revision: number }>();
    expect(page).toEqual({ slug: "staff-main", revision: 1 });
    const request = await env.DB.prepare("SELECT status FROM slug_change_requests WHERE id='slug-request-conflict'").first<{ status: string }>();
    expect(request?.status).toBe("pending");
    const audit = await env.DB.prepare("SELECT 1 AS found FROM audit_events WHERE operation='page.slug.approved' AND entity_id='slug-request-conflict'").first<{ found: number }>();
    expect(audit).toBeNull();
  });

  it("rolls back slug approval when a competing reservation appears after precheck", async () => {
    await env.DB.prepare("INSERT INTO staff_slug_capabilities(subject,granted_by,granted_at) VALUES ('staff-admin','staff-admin','2026-12-01T00:00:00Z')").run();
    await env.DB.prepare(`INSERT INTO slug_change_requests(id,page_id,business_id,requester_id,proposed_slug,reason,created_at)
      VALUES ('slug-request-race','staff-main','staff-biz','owner-1','concurrent-reserved','Requested by owner','2026-12-01T00:00:00Z')`).run();
    let injected = false;
    const raceDb = new Proxy(env.DB, {
      get(target, property, receiver) {
        if (property === "batch") return async (statements: Parameters<typeof target.batch>[0]) => {
          if (!injected) {
            injected = true;
            await env.DB.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('concurrent-reserved','other-main','alias','2026-12-01T00:00:00Z')").run();
          }
          return target.batch(statements);
        };
        const value = Reflect.get(target, property, receiver) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as Env["DB"];
    const response = await app.request("/admin/businesses/staff-biz/slug-change-requests/slug-request-race/decision", {
      method: "POST", headers: adminHeaders,
      body: JSON.stringify({ decision: "approved", reason: "Verified business identity", expectedRevision: 1 }),
    }, { ...env, DB: raceDb } as Env);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "slug_reserved" });
    const page = await env.DB.prepare("SELECT slug,draft_revision AS revision FROM business_pages WHERE id='staff-main'")
      .first<{ slug: string; revision: number }>();
    expect(page).toEqual({ slug: "staff-main", revision: 1 });
    const alias = await env.DB.prepare("SELECT kind FROM slug_registry WHERE slug='staff-main'").first<{ kind: string }>();
    expect(alias?.kind).toBe("canonical");
    const request = await env.DB.prepare("SELECT status FROM slug_change_requests WHERE id='slug-request-race'").first<{ status: string }>();
    expect(request?.status).toBe("pending");
    const audit = await env.DB.prepare("SELECT 1 AS found FROM audit_events WHERE operation='page.slug.approved' AND entity_id='slug-request-race'").first<{ found: number }>();
    expect(audit).toBeNull();
  });

  it("creates only a child branch under the granted business parent", async () => {
    const created = await app.request("/admin/businesses/staff-biz/branches", { method: "POST", headers: adminHeaders,
      body: JSON.stringify({ parentPageId: "staff-main", title: "Branch Two",
        slug: "branch-two", language: "en", templateId: "profile-default", timezone: "Pacific/Kiritimati",
        initialProfile: { businessName: "Synthetic" } }) }, env);
    expect(created.status).toBe(201);
    const createdBody = await created.json() as { pageId: string; pageKind: string };
    expect(createdBody).toMatchObject({ pageId: expect.stringMatching(/^page-[0-9a-f-]{36}$/), pageKind: "branch" });
    const persisted = await env.DB.prepare("SELECT id AS pageId,parent_page_id AS parentPageId,page_kind AS pageKind,slug FROM business_pages WHERE id=?")
      .bind(createdBody.pageId).first();
    expect(persisted).toEqual({ pageId: createdBody.pageId, parentPageId: "staff-main", pageKind: "branch", slug: "branch-two" });
    const second = await app.request("/admin/businesses/staff-biz/branches", { method: "POST", headers: adminHeaders,
      body: JSON.stringify({ parentPageId: "staff-main", title: "Branch Three", slug: "branch-three", language: "en",
        templateId: "profile-default", initialProfile: {} }) }, env);
    expect(second.status).toBe(201);
    expect((await second.json() as { pageId: string }).pageId).not.toBe(createdBody.pageId);
    const forbidden = await app.request("/admin/businesses/staff-biz/branches", { method: "POST",
      headers: { ...adminHeaders, "x-local-test-staff": "staff-auditor" }, body: JSON.stringify({ parentPageId: "staff-main",
        title: "Denied Branch", slug: "denied-branch", language: "en", templateId: "profile-default", initialProfile: {} }) }, env);
    expect(forbidden.status).toBe(403);
    const crossBusinessParent = await app.request("/admin/businesses/staff-biz/branches", { method: "POST", headers: adminHeaders,
      body: JSON.stringify({ parentPageId: "other-main", title: "Denied",
        slug: "branch-denied", language: "en", templateId: "profile-default", initialProfile: { businessName: "Synthetic" } }) }, env);
    expect(crossBusinessParent.status).toBe(404);
    const branches = await app.request("/admin/businesses/staff-biz/branches", { headers: adminHeaders }, env);
    const listed = await branches.json() as { branches: Array<{ pageId: string; timezone: string }> };
    expect(listed.branches).toEqual(expect.arrayContaining([
      expect.objectContaining({ pageId: "staff-branch", timezone: "Africa/Cairo" }),
      expect.objectContaining({ pageId: createdBody.pageId, timezone: "Pacific/Kiritimati" }),
    ]));
    const updated = await app.request(`/admin/businesses/staff-biz/pages/${createdBody.pageId}/timezone`, { method: "PUT", headers: adminHeaders,
      body: JSON.stringify({ timezone: "Europe/Paris", expectedRevision: 1 }) }, env);
    expect(updated.status).toBe(200);
    expect(await updated.json()).toEqual({ pageId: createdBody.pageId, timezone: "Europe/Paris", revision: 2 });
    const invalid = await app.request(`/admin/businesses/staff-biz/pages/${createdBody.pageId}/timezone`, { method: "PUT", headers: adminHeaders,
      body: JSON.stringify({ timezone: "Mars/Olympus", expectedRevision: 2 }) }, env);
    expect(invalid.status).toBe(400);
    const timezoneAudit = await env.DB.prepare("SELECT 1 AS found FROM audit_events WHERE operation='branch.timezone.update' AND entity_id=?").bind(createdBody.pageId).first<{ found: number }>();
    expect(timezoneAudit?.found).toBe(1);
  });

  it("reads and updates canonical revisioned business brand settings", async () => {
    const read = await app.request("/admin/businesses/staff-biz/brand", { headers: adminHeaders }, env);
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ businessId: "staff-biz", revision: 1, paletteId: "default", logoAssetId: null, coverAssetId: null });
    const updated = await app.request("/admin/businesses/staff-biz/brand", { method: "PUT", headers: adminHeaders,
      body: JSON.stringify({ expectedRevision: 1, paletteId: "harbor", logoAssetId: null, coverAssetId: null }) }, env);
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ revision: 2, paletteId: "harbor" });
    const stale = await app.request("/admin/businesses/staff-biz/brand", { method: "PUT", headers: adminHeaders,
      body: JSON.stringify({ expectedRevision: 1, paletteId: "berry", logoAssetId: null, coverAssetId: null }) }, env);
    expect(stale.status).toBe(409);
    const audit = await env.DB.prepare("SELECT 1 AS found FROM audit_events WHERE operation='business.brand.update' AND business_id='staff-biz'").first<{ found: number }>();
    expect(audit?.found).toBe(1);
  });

  it("limits Leads to named capabilities, filters by date/form and audits read/export", async () => {
    const leads = await app.request("/admin/businesses/staff-biz/pages/staff-main/leads?search=visitor&formId=staff-form&fromUtcDay=2026-12-01&throughUtcDay=2026-12-03", {
      headers: { ...adminHeaders, "x-local-test-staff": "staff-auditor" },
    }, env);
    expect(leads.status).toBe(200);
    const leadRows = (await leads.json() as { leads: Array<{ id: string; formId: string }> }).leads;
    expect(leadRows.map((lead) => lead.id)).toContain("lead-in-range");
    expect(leadRows.every((lead) => lead.formId === "staff-form")).toBe(true);
    const denied = await app.request("/admin/businesses/staff-biz/pages/staff-main/leads", {
      headers: { ...adminHeaders, "x-local-test-staff": "staff-editor" },
    }, env);
    expect(denied.status).toBe(403);
    const csv = await app.request("/admin/businesses/staff-biz/pages/staff-main/leads.csv?search=visitor&formId=staff-form&fromUtcDay=2026-12-01&throughUtcDay=2026-12-03", {
      headers: adminHeaders,
    }, env);
    expect(csv.status).toBe(200);
    const csvBytes = new Uint8Array(await csv.arrayBuffer());
    expect([...csvBytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const csvText = new TextDecoder().decode(csvBytes);
    expect(csvText).toContain("lead-in-range");
    expect(csvText).not.toContain("other@example.test");
    expect(csvText).toContain("'\t=2+2 visitor");
    expect(csvText).not.toContain(`,"\t=2+2 visitor"`);
    const deniedExport = await app.request("/admin/businesses/staff-biz/pages/staff-main/leads.csv?search=visitor", {
      headers: { ...adminHeaders, "x-local-test-staff": "staff-editor" },
    }, env);
    expect(deniedExport.status).toBe(403);
    const events = await env.DB.prepare("SELECT operation FROM audit_events WHERE business_id='staff-biz' ORDER BY created_at DESC").all<{ operation: string }>();
    expect(events.results?.map((event) => event.operation)).toContain("wifi_lead.search");
    expect(events.results?.map((event) => event.operation)).toContain("wifi_lead.export");
    const invalidDay = await app.request("/admin/businesses/staff-biz/pages/staff-main/leads?fromUtcDay=2026-02-31", {
      headers: { ...adminHeaders, "x-local-test-staff": "staff-auditor" },
    }, env);
    expect(invalidDay.status).toBe(400);
  });

  it("lists cards and manufacturing batches within business scope without exposing card tokens", async () => {
    const created = await app.request("/admin/businesses/staff-biz/manufacturing/batches", { method: "POST", headers: adminHeaders,
      body: JSON.stringify({ quantity: 3, idempotencyKey: "staff-inventory-batch" }) }, env);
    expect(created.status).toBe(201);
    const batch = await created.json() as { batchCode: string; quantity: number };
    const batches = await app.request(`/admin/businesses/staff-biz/manufacturing/batches?search=${encodeURIComponent(batch.batchCode)}`, { headers: adminHeaders }, env);
    expect(batches.status).toBe(200);
    expect(await batches.json()).toMatchObject({ batches: [{ batchCode: batch.batchCode, quantity: 3,
      stateCounts: { inactive: 3, active: 0, disabled: 0, retired: 0 } }] });
    const firstPage = await app.request("/admin/businesses/staff-biz/cards?limit=2", { headers: adminHeaders }, env);
    expect(firstPage.status).toBe(200);
    const first = await firstPage.json() as { cards: Array<{ serial: string; batchCode: string }>; nextAfter: string | null };
    expect(first.cards).toHaveLength(2);
    expect(first.nextAfter).toBe(first.cards[1]?.serial);
    expect(first.cards.every((card) => card.batchCode === batch.batchCode)).toBe(true);
    expect(JSON.stringify(first)).not.toContain("token");
    // The staff list shows "<first eight of the batch>-0002" for a long serial, so typing that must find the card.
    const short = `${batch.batchCode.slice(6, 14)}-0002`;
    const found = await app.request(`/admin/businesses/staff-biz/cards?search=${short}`, { headers: adminHeaders }, env);
    expect((await found.json() as { cards: Array<{ serial: string }> }).cards.map((card) => card.serial)).toEqual([`${batch.batchCode}-0002`]);
    const secondPage = await app.request(`/admin/businesses/staff-biz/cards?after=${encodeURIComponent(first.nextAfter ?? "")}&limit=2`, { headers: adminHeaders }, env);
    const second = await secondPage.json() as { cards: Array<{ serial: string }>; nextAfter: string | null };
    expect(second.cards).toHaveLength(1);
    expect(second.nextAfter).toBeNull();
    const denied = await app.request("/admin/businesses/staff-biz/cards", {
      headers: { ...adminHeaders, "x-local-test-staff": "staff-auditor" },
    }, env);
    expect(denied.status).toBe(403);
  });

  it("lists page-scoped private media and current draft placement counts", async () => {
    await env.DB.prepare(`INSERT INTO media_assets(id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES ('media-staff-1','staff-biz','staff-main','private','original','private/staff-biz/staff-main/media-staff-1','image/avif',12,?, '2026-12-01T00:00:00Z'),
      ('media-other-page','staff-biz','staff-branch','private','original','private/staff-biz/staff-branch/media-other-page','image/avif',9,?, '2026-12-01T00:00:00Z')`)
      .bind("a".repeat(64), "b".repeat(64)).run();
    await env.DB.prepare(`INSERT INTO page_media_references(page_id,media_asset_id,reference_key,created_at)
      VALUES ('staff-main','media-staff-1','profile.logo','2026-12-01T00:00:00Z'),
      ('staff-main','media-staff-1','profile.gallery.1','2026-12-01T00:00:00Z')`).run();
    const list = await app.request("/admin/businesses/staff-biz/pages/staff-main/media?search=avif", { headers: adminHeaders }, env);
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({ assets: [{ id: "media-staff-1", referencesCount: 2 }] });
    const crossBusiness = await app.request("/admin/businesses/other-biz/pages/staff-main/media", { headers: adminHeaders }, env);
    expect(crossBusiness.status).toBe(403);
    const mismatchedPage = await app.request("/admin/businesses/staff-biz/pages/other-main/media", { headers: adminHeaders }, env);
    expect(mismatchedPage.status).toBe(404);
  });

  it("discovers private originals and drafts across granted business pages with owning page details", async () => {
    await env.DB.prepare(`INSERT INTO media_assets(id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at,deleted_at)
      VALUES ('library-original','staff-biz','staff-main','private','original','private/staff-biz/staff-main/library-original','image/avif',12,?,'2026-12-01T00:00:00Z',NULL),
      ('library-draft','staff-biz','staff-branch','private','draft','private/staff-biz/staff-branch/library-draft','image/webp',9,?,'2026-12-02T00:00:00Z',NULL),
      ('library-public','staff-biz','staff-main','public','derivative','public/library-public','image/avif',5,?,'2026-12-03T00:00:00Z',NULL),
      ('library-deleted','staff-biz','staff-main','private','original','private/library-deleted','image/avif',5,?,'2026-12-03T00:00:00Z','2026-12-04T00:00:00Z')`)
      .bind("a".repeat(64), "b".repeat(64), "c".repeat(64), "d".repeat(64)).run();
    await env.DB.prepare(`INSERT INTO page_media_references(page_id,media_asset_id,reference_key,created_at)
      VALUES ('staff-main','library-original','profile.logo','2026-12-01T00:00:00Z'),
      ('staff-main','library-original','profile.gallery.1','2026-12-01T00:00:00Z')`).run();
    const response = await app.request("/admin/businesses/staff-biz/media?limit=10", { headers: adminHeaders }, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ assets: [
      { id: "library-draft", pageId: "staff-branch", pageTitle: "Branch One", pageKind: "branch", mediaRole: "draft", referencesCount: 0 },
      { id: "library-original", pageId: "staff-main", pageTitle: "Main Page", pageKind: "main", mediaRole: "original", referencesCount: 2 },
    ] });
    const searched = await app.request("/admin/businesses/staff-biz/media?search=Branch%20One", { headers: adminHeaders }, env);
    expect(await searched.json()).toMatchObject({ assets: [{ id: "library-draft" }] });
    const ungranted = await app.request("/admin/businesses/other-biz/media", { headers: adminHeaders }, env);
    expect(ungranted.status).toBe(403);
    const noRead = await app.request("/admin/businesses/staff-biz/media", {
      headers: { ...adminHeaders, "x-local-test-staff": "staff-editor" },
    }, env);
    expect(noRead.status).toBe(200);
  });

  it("tells a signed-in staff member their own role and rights, and refuses anyone else", async () => {
    const as = (subject: string) => app.request("/admin/me", { headers: { ...adminHeaders, "x-local-test-staff": subject } }, env);
    expect(await (await as("staff-editor")).json()).toEqual({ role: "editor", capabilities: ["read", "edit", "media"], addressRequests: false });
    await env.DB.prepare("INSERT INTO staff_slug_capabilities(subject,granted_by,granted_at) VALUES ('staff-admin','staff-admin','2026-12-01T00:00:00Z')").run();
    expect(await (await as("staff-admin")).json()).toMatchObject({ role: "administrator", addressRequests: true });
    expect((await as("nobody")).status).toBeGreaterThanOrEqual(401);
  });

  it("restricts staff access administration and atomically fences audited role changes", async () => {
    const denied = await app.request("/admin/staff-access", { headers: { ...adminHeaders, "x-local-test-staff": "staff-auditor" } }, env);
    expect(denied.status).toBe(403);
    const listed = await app.request("/admin/staff-access", { headers: adminHeaders }, env);
    expect(listed.status).toBe(200);
    const listedBody = await listed.json() as { viewer: string; staff: Array<{ subject: string; role: string; active: number; capabilities: string[] }> };
    expect(listedBody.viewer).toBe("staff-admin");
    const records = listedBody.staff;
    expect(records.find((item) => item.subject === "staff-editor")).toMatchObject({ role: "editor", active: 1, capabilities: expect.arrayContaining(["edit", "media"]) });
    const initial = await env.DB.prepare("SELECT updated_at FROM staff_identities WHERE subject='staff-editor'").first<{ updated_at: string }>();
    const url = "/admin/staff-access/staff-editor";
    const payload = { role: "auditor", active: true, expectedRole: "editor", expectedActive: true,
      expectedUpdatedAt: initial!.updated_at, reason: "Reduce support access" };
    const invalid = await app.request(url, { method: "PUT", headers: adminHeaders, body: JSON.stringify({ ...payload, reason: " " }) }, env);
    expect(invalid.status).toBe(400);
    const stale = await app.request(url, { method: "PUT", headers: adminHeaders,
      body: JSON.stringify({ ...payload, expectedUpdatedAt: "stale" }) }, env);
    expect(stale.status).toBe(409);
    expect((await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE operation='staff.access.update'").first<{ count: number }>())?.count).toBe(0);
    const changed = await app.request(url, { method: "PUT", headers: adminHeaders, body: JSON.stringify(payload) }, env);
    expect(changed.status).toBe(200);
    expect((await env.DB.prepare("SELECT role,active FROM staff_identities WHERE subject='staff-editor'").first<{ role: string }>())?.role).toBe("auditor");
    const audit = await env.DB.prepare("SELECT metadata_json FROM audit_events WHERE operation='staff.access.update'").first<{ metadata_json: string }>();
    expect(JSON.parse(audit!.metadata_json)).toEqual({ role: "auditor", active: true, reason: "Reduce support access" });
    const deactivate = await app.request("/admin/staff-access/test-admin", { method: "PUT", headers: adminHeaders,
      body: JSON.stringify({ role: "administrator", active: false, expectedRole: "administrator", expectedActive: true,
        expectedUpdatedAt: "2026-12-01T00:00:00Z", reason: "Remove unused access" }) }, env);
    expect(deactivate.status).toBe(200);
    const deactivated = await app.request("/admin/staff-access/staff-auditor", { method: "PUT", headers: adminHeaders,
      body: JSON.stringify({ role: "auditor", active: false, expectedRole: "auditor", expectedActive: true,
        expectedUpdatedAt: "2026-12-01T00:00:00Z", reason: "Account closed" }) }, env);
    expect(deactivated.status).toBe(200);
    const self = await app.request("/admin/staff-access/staff-admin", { method: "PUT", headers: adminHeaders,
      body: JSON.stringify({ ...payload, role: "publisher", expectedRole: "administrator", expectedUpdatedAt: "2026-12-01T00:00:00Z" }) }, env);
    expect(self.status).toBe(409);
  });

  it("assigns plan tiers only to authorized staff and audits the revision change atomically", async () => {
    const path = "/admin/businesses/staff-biz/plan-tier";
    const current = await app.request(path, { headers: adminHeaders }, env);
    expect(await current.json()).toMatchObject({ tier: 1, planTier: "T1", revision: 1, imageUsage: 0, imageLimit: 35 });
    const denied = await app.request(path, { method: "PUT", headers: { ...adminHeaders, "x-local-test-staff": "staff-editor" },
      body: JSON.stringify({ tier: 2, reason: "Assigned by staff", expectedRevision: 1 }) }, env);
    expect(denied.status).toBe(403);
    const crossBusiness = await app.request("/admin/businesses/other-biz/plan-tier", { headers: adminHeaders }, env);
    expect(crossBusiness.status).toBe(403);
    const invalid = await app.request(path, { method: "PUT", headers: adminHeaders,
      body: JSON.stringify({ tier: 5, reason: "Invalid", expectedRevision: 1 }) }, env);
    expect(invalid.status).toBe(400);
    const stale = await app.request(path, { method: "PUT", headers: adminHeaders,
      body: JSON.stringify({ tier: 2, reason: "Assigned by staff", expectedRevision: 0 }) }, env);
    expect(stale.status).toBe(409);
    expect((await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE operation='business.plan_tier.change'").first<{ count: number }>())?.count).toBe(0);
    const updated = await app.request(path, { method: "PUT", headers: adminHeaders,
      body: JSON.stringify({ tier: 2, reason: "Contract upgrade", expectedRevision: 1 }) }, env);
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ tier: 2, planTier: "T2", revision: 2, imageLimit: 120 });
    const audit = await env.DB.prepare("SELECT metadata_json FROM audit_events WHERE operation='business.plan_tier.change'").first<{ metadata_json: string }>();
    expect(JSON.parse(audit!.metadata_json)).toMatchObject({ tier: 2, reason: "Contract upgrade", revision: 2 });
  });
});
