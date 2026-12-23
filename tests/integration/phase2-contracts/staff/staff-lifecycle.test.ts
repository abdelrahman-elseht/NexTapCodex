// Exercises staff lifecycle routes against a fresh local D1 database.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { listOwnerBusinessPages } from "../../../../workers/phase1-foundation/src/domain/owner-pages";
import { replaceCard, setBusinessArchived } from "../../../../workers/phase1-foundation/src/domain/staff-lifecycle";
import app from "../../../../workers/phase1-foundation/src/index";
import type { Env } from "../../../../workers/phase1-foundation/src/env";

const migrations = resolve("infra/cloudflare/d1/migrations");
const admin = { "content-type": "application/json", "x-local-test-staff": "life-admin" };
const payload = (expectedRevision: number, reason = "Lifecycle test") => ({ expectedRevision, reason });
describe("staff lifecycle contracts", () => {
  let runtime: Miniflare; let env: Env;
  beforeAll(async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "staff-lifecycle" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await runtime.getD1Database("DB");
    for (const file of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
      if (file === "0014_staff_lifecycle.sql") {
        await DB.prepare(`INSERT INTO businesses(id,name,status,image_plan_tier,plan_tier,created_at,updated_at)
          VALUES ('life-migration-sentinel','Preserved through migration','active','T4','T3','2026-12-06','2026-12-06')`).run();
        await DB.prepare(`INSERT INTO business_pages(id,business_id,page_kind,title,slug,created_at,updated_at)
          VALUES ('life-sentinel-page','life-migration-sentinel','main','Sentinel','life-sentinel','2026-12-06','2026-12-06')`).run();
      }
      const sql = (await readFile(join(migrations, file), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const part of sql.split(";").map((item) => item.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(part)) await DB.prepare(part).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES
      ('life-admin','administrator',1,'2026-12-07','2026-12-07'),('life-publisher','publisher',1,'2026-12-07','2026-12-07'),
      ('life-editor','editor',1,'2026-12-07','2026-12-07'),('life-auditor','auditor',1,'2026-12-07','2026-12-07')`).run();
    await DB.prepare(`INSERT INTO businesses(id,name,status,image_plan_tier,plan_tier,created_at,updated_at)
      VALUES ('life-business','Lifecycle business','active','T1','T1','2026-12-07','2026-12-07')`).run();
    await DB.prepare(`INSERT INTO staff_business_grants(subject,business_id,granted_by,created_at) VALUES
      ('life-admin','life-business','life-admin','2026-12-07'),('life-publisher','life-business','life-admin','2026-12-07'),
      ('life-editor','life-business','life-admin','2026-12-07'),('life-auditor','life-business','life-admin','2026-12-07')`).run();
    await DB.prepare(`INSERT INTO business_pages(id,business_id,parent_page_id,page_kind,title,slug,language,template_id,availability_state,created_at,updated_at)
      VALUES ('life-main','life-business',NULL,'main','Main','life-main','en','profile-default','available','2026-12-07','2026-12-07'),
      ('life-branch','life-business','life-main','branch','Branch','life-branch','en','profile-default','unavailable','2026-12-07','2026-12-07')`).run();
    await DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,active,created_at,updated_at)
      VALUES ('life-owner','https://owner.example.test','life-subject','owner@example.test','owner@example.test',1,'2026-12-07','2026-12-07')`).run();
    await DB.prepare(`INSERT INTO owner_service_settings(business_id,enabled,updated_at) VALUES ('life-business',1,'2026-12-07')`).run();
    await DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,active,created_at,updated_at)
      VALUES ('life-membership','life-owner','life-business','owner',1,'2026-12-07','2026-12-07')`).run();
    await DB.prepare(`INSERT INTO card_batches(id,business_id,batch_code,quantity,created_by,created_at) VALUES ('life-batch','life-business','LIFE-BATCH',2,'life-admin','2026-12-07')`).run();
    await DB.prepare(`INSERT INTO cards(id,batch_id,token,serial,state,assigned_page_id,revision,created_at,updated_at)
      VALUES ('life-old','life-batch','old-token','OLD','active','life-main',1,'2026-12-07','2026-12-07'),
      ('life-new','life-batch','new-token','NEW','inactive',NULL,1,'2026-12-07','2026-12-07'),
      ('life-disabled','life-batch','disabled-token','DISABLED','disabled',NULL,1,'2026-12-07','2026-12-07')`).run();
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", OWNER_ACCESS_ISSUER: "https://nextap.cloudflareaccess.com", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await runtime.getR2Bucket("PUBLIC_OUTPUT"), PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"), ASSETS: { fetch: async () => new Response(null, { status: 404 }) } } as unknown as Env;
  });
  afterAll(async () => runtime?.dispose());

  it("edits business details with a reason and stale revision fence", async () => {
    const path = "/admin/businesses/life-business";
    const updated = await app.request(path, { method: "PUT", headers: admin,
      body: JSON.stringify({ name: "Renamed lifecycle business", expectedRevision: 1, reason: "Corrected legal name" }) }, env);
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ name: "Renamed lifecycle business", revision: 2 });
    const stale = await app.request(path, { method: "PUT", headers: admin,
      body: JSON.stringify({ name: "Ignored stale name", expectedRevision: 1, reason: "Stale edit" }) }, env);
    expect(stale.status).toBe(409);
    expect((await env.DB.prepare("SELECT metadata_json FROM audit_events WHERE operation='business.details.update'").first<{ metadata_json: string }>())
      ?.metadata_json).toContain("Corrected legal name");
  });

  it("archives and restores a business, its owner discovery, public availability, and directory filter", async () => {
    expect(await env.DB.prepare("SELECT name,plan_tier AS planTier,image_plan_tier AS imagePlanTier,revision FROM businesses WHERE id='life-migration-sentinel'").first())
      .toEqual({ name: "Preserved through migration", planTier: "T3", imagePlanTier: "T4", revision: 1 });
    expect(await env.DB.prepare("SELECT business_id FROM business_pages WHERE id='life-sentinel-page'").first()).toEqual({ business_id: "life-migration-sentinel" });
    const owner = { identityId: "life-owner", issuer: "https://owner.example.test", subject: "life-subject" };
    expect((await listOwnerBusinessPages(env.DB, owner)).length).toBe(1);
    const initialDirectory = await app.request("/admin/businesses", { headers: admin }, env);
    expect(((await initialDirectory.json()) as { businesses: unknown[] }).businesses).toHaveLength(1);
    expect((await app.request("/admin/businesses/life-business/archive", { method: "POST", headers: admin, body: JSON.stringify(payload(2)) }, env)).status).toBe(200);
    expect(await listOwnerBusinessPages(env.DB, owner)).toEqual([]);
    const defaultDirectory = await app.request("/admin/businesses", { headers: admin }, env);
    expect(((await defaultDirectory.json()) as { businesses: unknown[] }).businesses).toHaveLength(0);
    const archivedDirectory = await app.request("/admin/businesses?showArchived=true", { headers: admin }, env);
    expect(((await archivedDirectory.json()) as { businesses: unknown[] }).businesses).toHaveLength(1);
    expect(await env.DB.prepare("SELECT availability_state FROM business_pages WHERE id='life-main'").first()).toEqual({ availability_state: "unavailable" });
    expect((await app.request("/admin/businesses/life-business/restore", { method: "POST", headers: admin, body: JSON.stringify(payload(3)) }, env)).status).toBe(200);
    expect((await listOwnerBusinessPages(env.DB, owner)).length).toBe(1);
    expect(await env.DB.prepare("SELECT id,availability_state FROM business_pages WHERE business_id='life-business' ORDER BY id").all()).toMatchObject({ results: [
      { id: "life-branch", availability_state: "unavailable" }, { id: "life-main", availability_state: "available" },
    ] });
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE operation IN ('business.archive','business.restore')").first<{ n: number }>())?.n).toBe(2);
    expect((await app.request("/admin/businesses/life-business/archive", { method: "POST", headers: admin, body: JSON.stringify(payload(2)) }, env)).status).toBe(409);
  });

  it("guards the main page, fences stale revisions, and denies unauthorized lifecycle operations", async () => {
    const main = await app.request("/admin/businesses/life-business/pages/life-main/archive", { method: "POST", headers: { ...admin, "x-local-test-staff": "life-publisher" }, body: JSON.stringify(payload(3)) }, env);
    expect(main.status).toBe(409);
    const denied = await app.request("/admin/businesses/life-business/archive", { method: "POST", headers: { ...admin, "x-local-test-staff": "life-editor" }, body: JSON.stringify(payload(1)) }, env);
    expect(denied.status).toBe(403);
    const forbiddenPage = await app.request("/admin/businesses/life-business/pages/life-branch/archive", { method: "POST", headers: { ...admin, "x-local-test-staff": "life-auditor" }, body: JSON.stringify(payload(1)) }, env);
    expect(forbiddenPage.status).toBe(403);
    const branchPage = await app.request("/admin/businesses/life-business/pages/life-branch", { headers: { ...admin, "x-local-test-staff": "life-publisher" } }, env);
    const branchRevision = ((await branchPage.json()) as { revision: number }).revision;
    expect(branchRevision).toBe((await env.DB.prepare("SELECT revision FROM business_pages WHERE id='life-branch'").first<{ revision: number }>())!.revision);
    const archived = await app.request("/admin/businesses/life-business/pages/life-branch/archive", { method: "POST", headers: { ...admin, "x-local-test-staff": "life-publisher" }, body: JSON.stringify(payload(branchRevision)) }, env);
    expect(archived.status).toBe(200);
    expect((await app.request("/admin/businesses/life-business/pages/life-branch/restore", { method: "POST", headers: { ...admin, "x-local-test-staff": "life-publisher" }, body: JSON.stringify(payload(branchRevision)) }, env)).status).toBe(409);
    const restored = await app.request("/admin/businesses/life-business/pages/life-branch/restore", { method: "POST", headers: { ...admin, "x-local-test-staff": "life-publisher" }, body: JSON.stringify(payload(branchRevision + 1)) }, env);
    expect(restored.status).toBe(200);
    expect(await env.DB.prepare("SELECT availability_state AS state,archived_at AS archivedAt FROM business_pages WHERE id='life-branch'").first())
      .toEqual({ state: "unavailable", archivedAt: null });
  });

  it("archives a main page only after its business is archived", async () => {
    await env.DB.prepare(`INSERT INTO businesses(id,name,status,image_plan_tier,plan_tier,created_at,updated_at)
      VALUES ('life-main-guard','Main page guard','active','T1','T1','2026-12-07','2026-12-07')`).run();
    await env.DB.prepare(`INSERT INTO staff_business_grants(subject,business_id,granted_by,created_at) VALUES ('life-admin','life-main-guard','life-admin','2026-12-07')`).run();
    await env.DB.prepare(`INSERT INTO business_pages(id,business_id,parent_page_id,page_kind,title,slug,language,template_id,availability_state,created_at,updated_at)
      VALUES ('life-guard-main','life-main-guard',NULL,'main','Guard main','life-guard-main','en','profile-default','available','2026-12-07','2026-12-07')`).run();
    const pagePath = "/admin/businesses/life-main-guard/pages/life-guard-main/archive";
    const pageRevision = async () => (await env.DB.prepare("SELECT revision FROM business_pages WHERE id='life-guard-main'").first<{ revision: number }>())!.revision;
    const blocked = await app.request(pagePath, { method: "POST", headers: admin, body: JSON.stringify(payload(await pageRevision())) }, env);
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toMatchObject({ error: "main_page_archive_requires_business_archive" });
    expect((await app.request("/admin/businesses/life-main-guard/archive", { method: "POST", headers: admin, body: JSON.stringify(payload(1)) }, env)).status).toBe(200);
    const allowed = await app.request(pagePath, { method: "POST", headers: admin, body: JSON.stringify(payload(await pageRevision())) }, env);
    expect(allowed.status).toBe(200);
    expect(await env.DB.prepare("SELECT archived_at IS NOT NULL AS archived FROM business_pages WHERE id='life-guard-main'").first()).toEqual({ archived: 1 });
  });

  it("rolls back a page archive when its atomic audit insert fails", async () => {
    const branchRevision = (await env.DB.prepare("SELECT revision FROM business_pages WHERE id='life-branch'").first<{ revision: number }>())!.revision;
    await env.DB.prepare(`CREATE TRIGGER fail_lifecycle_audit BEFORE INSERT ON audit_events
      WHEN NEW.operation='page.archive' BEGIN SELECT RAISE(ABORT,'injected audit failure'); END`).run();
    const response = await app.request("/admin/businesses/life-business/pages/life-branch/archive", { method: "POST",
      headers: { ...admin, "x-local-test-staff": "life-publisher" }, body: JSON.stringify(payload((await env.DB.prepare("SELECT revision FROM business_pages WHERE id='life-branch'").first<{ revision: number }>())!.revision)) }, env);
    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(await env.DB.prepare("SELECT availability_state AS state,archived_at AS archivedAt,revision FROM business_pages WHERE id='life-branch'").first())
      .toEqual({ state: "unavailable", archivedAt: null, revision: branchRevision });
  });

  it("does not archive child pages or audit when the business revision-fenced update affects zero rows", async () => {
    await env.DB.prepare(`CREATE TRIGGER ignore_lifecycle_business_update BEFORE UPDATE ON businesses
      WHEN OLD.id='life-business' AND NEW.status='inactive' BEGIN SELECT RAISE(IGNORE); END`).run();
    const before = await env.DB.prepare("SELECT availability_state AS state,revision,business_archive_availability_state AS saved FROM business_pages WHERE id='life-main'").first();
    const auditCount = (await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE operation='business.archive'").first<{ n: number }>())!.n;
    await expect(setBusinessArchived(env.DB, { businessId: "life-business", actorId: "life-admin", archive: true,
      expectedRevision: 3, reason: "stale archive" })).rejects.toMatchObject({ status: 409 });
    expect(await env.DB.prepare("SELECT availability_state AS state,revision,business_archive_availability_state AS saved FROM business_pages WHERE id='life-main'").first()).toEqual(before);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE operation='business.archive'").first<{ n: number }>())?.n).toBe(auditCount);
    await env.DB.prepare("DROP TRIGGER ignore_lifecycle_business_update").run();
  });

  it("does not disable or audit the old card when the replacement update affects zero rows", async () => {
    await env.DB.prepare(`CREATE TRIGGER ignore_lifecycle_replacement_update BEFORE UPDATE ON cards
      WHEN OLD.id='life-new' AND NEW.state='active' BEGIN SELECT RAISE(IGNORE); END`).run();
    const oldBefore = await env.DB.prepare("SELECT state,revision FROM cards WHERE id='life-old'").first();
    await expect(replaceCard(env.DB, { businessId: "life-business", cardId: "life-old", replacementCardId: "life-new",
      actorId: "life-admin", expectedRevision: 1, reason: "replacement race" })).rejects.toMatchObject({ status: 409 });
    expect(await env.DB.prepare("SELECT state,revision FROM cards WHERE id='life-old'").first()).toEqual(oldBefore);
    expect(await env.DB.prepare("SELECT state,assigned_page_id AS pageId,revision FROM cards WHERE id='life-new'").first())
      .toEqual({ state: "inactive", pageId: null, revision: 1 });
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE operation='card.replace'").first<{ n: number }>())?.n).toBe(0);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM card_assignment_history WHERE card_id IN ('life-old','life-new')").first<{ n: number }>())?.n).toBe(0);
    await env.DB.prepare("DROP TRIGGER ignore_lifecycle_replacement_update").run();
  });

  it("replaces a card atomically and rejects a replacement outside the eligible state", async () => {
    await env.DB.prepare("UPDATE business_pages SET availability_state='available' WHERE id='life-main'").run();
    const path = "/admin/businesses/life-business/cards/life-old/replace";
    const invalid = await app.request(path, { method: "POST", headers: admin, body: JSON.stringify({ ...payload(1), replacementCardId: "missing" }) }, env);
    expect(invalid.status).toBe(409);
    const ineligible = await app.request(path, { method: "POST", headers: admin,
      body: JSON.stringify({ ...payload(1), replacementCardId: "life-disabled" }) }, env);
    expect(ineligible.status).toBe(409);
    const result = await app.request(path, { method: "POST", headers: admin, body: JSON.stringify({ ...payload(1), replacementCardId: "life-new" }) }, env);
    expect(result.status).toBe(200);
    expect(await env.DB.prepare("SELECT id,state,assigned_page_id AS pageId FROM cards WHERE id IN ('life-new','life-old') ORDER BY id").all()).toMatchObject({ results: [
      { id: "life-new", state: "active", pageId: "life-main" }, { id: "life-old", state: "disabled", pageId: "life-main" },
    ] });
    expect((await env.DB.prepare("SELECT reason FROM card_assignment_history WHERE card_id='life-old'").first<{ reason: string }>())?.reason).toBe("replaced");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE operation='card.replace'").first<{ n: number }>())?.n).toBe(1);
  });
});
