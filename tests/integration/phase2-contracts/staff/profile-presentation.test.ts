import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../../../workers/phase1-foundation/src/index";
import type { Env } from "../../../../workers/phase1-foundation/src/env";

const migrations = resolve("infra/cloudflare/d1/migrations");
const headers = { "content-type": "application/json", "x-local-test-staff": "staff-admin" };

describe("staff profile palettes and business-type presets", () => {
  let runtime: Miniflare;
  let env: Env;

  beforeEach(async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase2-profile-presentation" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"],
      kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await runtime.getD1Database("DB");
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const sql = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of sql.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.batch([
      DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES('staff-admin','administrator',1,'now','now')"),
      DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES('staff-auditor','auditor',1,'now','now')"),
      DB.prepare("INSERT INTO businesses(id,name,status,plan_tier,created_at,updated_at) VALUES('biz','Business','active','T2','now','now')"),
      DB.prepare("INSERT INTO staff_business_grants(subject,business_id,granted_by,created_at) VALUES('staff-admin','biz','staff-admin','now')"),
      DB.prepare("INSERT INTO business_pages(id,business_id,title,slug,language,template_id,created_at,updated_at) VALUES('page','biz','Page','page','en','profile-default','now','now')"),
    ]);
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await runtime.getR2Bucket("PUBLIC_OUTPUT"), PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"), ASSETS: { fetch: async () => new Response(null, { status: 404 }) } } as unknown as Env;
  });

  afterEach(async () => runtime?.dispose());

  it("validates palette CRUD, fences stale edits, audits assignment, and keeps archived assignments resolvable", async () => {
    const invalid = await app.request("/admin/profile-palettes", { method: "POST", headers,
      body: JSON.stringify({ nameEn: "Bad", nameAr: "سيء", primaryColor: "red", secondaryColor: "#ffffff" }) }, env);
    expect(invalid.status).toBe(400);
    // Colours whose text would not read (WCAG AA) are refused; the staff creator offers the readable ones (#920e1d here).
    const unreadable = await app.request("/admin/profile-palettes", { method: "POST", headers,
      body: JSON.stringify({ nameEn: "Rose", nameAr: "وردي", primaryColor: "#aa1122", secondaryColor: "#bbccdd" }) }, env);
    expect(unreadable.status).toBe(400);
    expect(await unreadable.json()).toMatchObject({ error: "palette_contrast_failed" });
    // A seeded palette from before the check (Terracotta) is cloned as its readable version.
    const terracottaClone = await app.request("/admin/profile-palettes/terracotta/clone", { method: "POST", headers,
      body: JSON.stringify({ nameEn: "Terracotta copy", nameAr: "نسخة طوبي" }) }, env);
    expect(terracottaClone.status).toBe(201);
    expect(await terracottaClone.json()).toMatchObject({ primaryColor: "#793B23", secondaryColor: "#E8C198" });
    const created = await app.request("/admin/profile-palettes", { method: "POST", headers,
      body: JSON.stringify({ nameEn: "Rose", nameAr: "وردي", primaryColor: "#920e1d", secondaryColor: "#bbccdd" }) }, env);
    expect(created.status).toBe(201);
    const palette = await created.json() as { id: string; revision: number };
    const auditorRead = await app.request("/admin/profile-palettes", { headers: { ...headers, "x-local-test-staff": "staff-auditor" } }, env);
    expect(auditorRead.status).toBe(200);
    const denied = await app.request("/admin/profile-palettes", { method: "POST", headers: { ...headers, "x-local-test-staff": "staff-auditor" },
      body: JSON.stringify({ nameEn: "Denied", nameAr: "מרופס", primaryColor: "#111111", secondaryColor: "#222222" }) }, env);
    expect(denied.status).toBe(403);
    const clone = await app.request(`/admin/profile-palettes/${palette.id}/clone`, { method: "POST", headers,
      body: JSON.stringify({ nameEn: "Rose Clone", nameAr: "نسخة وردية" }) }, env);
    expect(clone.status).toBe(201);
    expect(await clone.json()).toMatchObject({ primaryColor: "#920E1D", secondaryColor: "#BBCCDD" });

    const updated = await app.request(`/admin/profile-palettes/${palette.id}`, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, nameEn: "Rose Red", nameAr: "أحمر وردي", primaryColor: "#920e1d", secondaryColor: "#bbccdd" }) }, env);
    expect(updated.status).toBe(200);
    const stale = await app.request(`/admin/profile-palettes/${palette.id}`, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, nameEn: "Old", nameAr: "قديم", primaryColor: "#920e1d", secondaryColor: "#bbccdd" }) }, env);
    expect(stale.status).toBe(409);

    const brand = await app.request("/admin/businesses/biz/brand", { headers }, env);
    expect(brand.status).toBe(200);
    const brandValue = await brand.json() as { revision: number };
    const assign = await app.request("/admin/businesses/biz/brand", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: brandValue.revision, paletteId: palette.id, logoAssetId: null, coverAssetId: null }) }, env);
    expect(assign.status).toBe(200);
    const archived = await app.request(`/admin/profile-palettes/${palette.id}/archive`, { method: "POST", headers,
      body: JSON.stringify({ expectedRevision: 2 }) }, env);
    expect(archived.status).toBe(200);
    expect(await app.request("/admin/businesses/biz/brand", { headers }, env)).toMatchObject({ status: 200 });
    await expect(env.DB.prepare("SELECT palette_id FROM business_brand_settings WHERE business_id='biz'").first())
      .resolves.toEqual({ palette_id: palette.id });
    const audit = await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE operation='business.brand.update'").first<{ count: number }>();
    expect(audit?.count).toBe(1);
  });

  it("lets only an administrator create, clone, update or archive the shared palettes", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES('staff-editor','editor',1,'now','now')"),
      env.DB.prepare("INSERT INTO staff_business_grants(subject,business_id,granted_by,created_at) VALUES('staff-editor','biz','staff-admin','now')"),
    ]);
    const editor = { ...headers, "x-local-test-staff": "staff-editor" };
    const body = JSON.stringify({ nameEn: "Mint", nameAr: "نعناع", primaryColor: "#0a5a39", secondaryColor: "#ddeeff" });
    const editorCreate = await app.request("/admin/profile-palettes", { method: "POST", headers: editor, body }, env);
    expect(editorCreate.status).toBe(403);
    await expect(env.DB.prepare("SELECT COUNT(*) AS count FROM profile_palettes WHERE name_en='Mint'").first()).resolves.toEqual({ count: 0 });
    const adminCreate = await app.request("/admin/profile-palettes", { method: "POST", headers, body }, env);
    expect(adminCreate.status).toBe(201);
    const palette = await adminCreate.json() as { id: string };
    for (const [method, path, payload] of [
      ["POST", `/admin/profile-palettes/${palette.id}/clone`, { nameEn: "Mint Clone", nameAr: "نسخة" }],
      ["PUT", `/admin/profile-palettes/${palette.id}`, { expectedRevision: 1, nameEn: "Mint 2", nameAr: "نعناع", primaryColor: "#0a5a39", secondaryColor: "#ddeeff" }],
      ["POST", `/admin/profile-palettes/${palette.id}/archive`, { expectedRevision: 1 }],
    ] as const) {
      const refused = await app.request(path, { method, headers: editor, body: JSON.stringify(payload) }, env);
      expect(refused.status, path).toBe(403);
    }
    expect((await app.request("/admin/profile-palettes", { headers: editor }, env)).status).toBe(200);
  });

  it("assigns a code-defined page preset with revision CAS and atomic audit", async () => {
    await env.DB.prepare("INSERT INTO page_sections(id,page_id,section_kind,position,enabled,content_json,revision,updated_at) VALUES('profile-view','page','profile-view',0,1,'{}',1,'now')").run();
    const registry = await app.request("/admin/business-type-presets", { headers }, env);
    expect(await registry.json()).toMatchObject({ presets: expect.arrayContaining([
      expect.objectContaining({ id: "restaurant", fulfilmentModes: ["dine_in", "pickup", "delivery"] }),
      expect.objectContaining({ id: "clothing", fieldSuggestions: expect.arrayContaining([expect.objectContaining({ fieldKey: "size" })]) }),
    ]) });
    const assigned = await app.request("/admin/businesses/biz/pages/page/business-type-preset", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, presetId: "restaurant" }) }, env);
    expect(assigned.status).toBe(200);
    expect(await assigned.json()).toMatchObject({ businessTypePresetId: "restaurant", draftRevision: 2 });
    const stale = await app.request("/admin/businesses/biz/pages/page/business-type-preset", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, presetId: "salon" }) }, env);
    expect(stale.status).toBe(409);
    const invalidQuickActions = await app.request("/admin/businesses/biz/pages/page/quick-actions", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 2, quickActionsPerRow: 1 }) }, env);
    expect(invalidQuickActions.status).toBe(400);
    const savedQuickActions = await app.request("/admin/businesses/biz/pages/page/quick-actions", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 2, quickActionsPerRow: 5 }) }, env);
    expect(savedQuickActions.status).toBe(200);
    expect(await savedQuickActions.json()).toMatchObject({ draftRevision: 3, quickActionsPerRow: 5 });
    await expect(env.DB.prepare("SELECT operation,metadata_json FROM audit_events WHERE operation='staff.page_preset.assign'").first())
      .resolves.toMatchObject({ operation: "staff.page_preset.assign", metadata_json: expect.stringContaining("restaurant") });
  });

  it("validates and saves order charges through the staff page endpoint", async () => {
    await env.DB.prepare("INSERT INTO page_sections(id,page_id,section_kind,position,enabled,content_json,revision,updated_at) VALUES('profile-view','page','profile-view',0,1,'{}',1,'now')").run();
    const invalid = await app.request("/admin/businesses/biz/pages/page/order-charges", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, orderCharges: { delivery: { servicePercent: 12 } } }) }, env);
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: "invalid_request" });
    const saved = await app.request("/admin/businesses/biz/pages/page/order-charges", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, orderCharges: { onsite: { taxPercent: 14, servicePercent: 12 }, delivery: { deliveryFeeMinor: 250 } } }) }, env);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ draftRevision: 2, orderCharges: { onsite: { taxPercent: 14, servicePercent: 12 }, delivery: { deliveryFeeMinor: 250 } } });
    const loaded = await app.request("/admin/businesses/biz/pages/page/order-charges", { headers }, env);
    expect(await loaded.json()).toMatchObject({ draftRevision: 2, orderCharges: { delivery: { deliveryFeeMinor: 250 } } });
  });
});
