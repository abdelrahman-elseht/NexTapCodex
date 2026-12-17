// Guest page template choice: the owner's one pick, staff changes, and what publishing writes (migration 0049,
// domain/site-template-choice.ts, domain/staff-brand.ts, domain/profile-presentation.ts, domain/publication.ts).
import { readFile, readdir } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../../workers/phase1-foundation/src/index";
import type { Env } from "../../../workers/phase1-foundation/src/env";
import { siteTemplate } from "../../../workers/phase1-foundation/src/domain/site-templates";

const staffHeaders = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const ownerHeaders = { "content-type": "application/json", "x-local-test-owner": "tpl-owner",
  "x-local-test-owner-email": "Tpl@example.test", "x-owner-grant-revision": "1",
  "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1",
  "x-owner-source-module-revision": "1" };
const profile = {
  language: "en", direction: "ltr", brandName: "Template Cafe", businessName: "Template Cafe",
  logo: { src: "/profile-assets/site/assets/logo.svg", alt: "Business logo" },
  cover: { src: "profile_cover.webp", alt: "Business cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Synthetic" }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "/profile-assets/site/assets/logo.svg", alt: "Business logo" },
};
const espresso = siteTemplate("espresso");

describe("guest page template choice and publication", () => {
  let runtime: Miniflare | undefined;
  let env: Env;
  let DB: Env["DB"];
  let PUBLIC_OUTPUT: Env["PUBLIC_OUTPUT"];

  const staff = (path: string, method: string, body?: unknown) => app.request(path, {
    method, headers: staffHeaders, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
  const ownerPick = (siteTemplateId: string, expectedRevision: number) => app.request("/owner/businesses/tpl/site-template", {
    method: "PUT", headers: ownerHeaders, body: JSON.stringify({ expectedRevision, siteTemplateId }) }, env);
  const brandRevision = async () => (await DB.prepare("SELECT revision FROM business_brand_settings WHERE business_id='tpl'")
    .first<{ revision: number }>())!.revision;
  const staffBrand = async (siteTemplateId: string | null | undefined) => staff("/admin/businesses/tpl/brand", "PUT", {
    expectedRevision: await brandRevision(), paletteId: "default", logoAssetId: null, coverAssetId: null,
    ...(siteTemplateId === undefined ? {} : { siteTemplateId }) });
  let publishes = 0;
  const publish = async () => {
    publishes += 1;
    const response = await staff("/admin/businesses/tpl/pages/tpl-main/publish", "POST", {
      expectedDraftRevision: 2, operationId: `publish-${publishes}`, idempotencyKey: `publish-${publishes}` });
    expect(response.status, await response.clone().text()).toBe(200);
    const { htmlKey } = await response.json() as { htmlKey: string };
    const row = await DB.prepare("SELECT snapshot_json FROM page_publications WHERE html_key=?").bind(htmlKey).first<{ snapshot_json: string }>();
    const html = await (await PUBLIC_OUTPUT.get(htmlKey))!.text();
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(html))),
      (byte) => byte.toString(16).padStart(2, "0")).join("");
    return { html, sha, snapshot: JSON.parse(row!.snapshot_json) as {
      brand: Record<string, unknown>; presentation: { palette: { primary: string; secondary: string }; siteTemplate?: string };
      profile: { presentation: unknown } } };
  };

  beforeEach(async () => {
    publishes = 0;
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "phase2-site-template" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    DB = await runtime.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir("infra/cloudflare/d1/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
      const source = await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8");
      for (const statement of source.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    PUBLIC_OUTPUT = await runtime.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"];
    env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience",
      DB, PUBLIC_OUTPUT, PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"), PUBLIC_PROFILE_ORIGIN: "https://nextap.example",
      ASSETS: { fetch: async () => new Response("missing", { status: 404 }) },
    } as unknown as Env;
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    expect((await staff("/admin/businesses", "POST", { businessId: "tpl", name: "Template Cafe", imagePlanTier: "T2" })).status).toBe(201);
    expect((await staff("/admin/businesses/tpl/pages", "POST", { pageId: "tpl-main", title: "Main", slug: "tpl-main", language: "en",
      templateId: "profile-default", initialProfile: profile })).status).toBe(201);
    expect((await staff("/admin/businesses/tpl/pages/tpl-main/business-type-preset", "PUT", { expectedRevision: 1, presetId: "restaurant" })).status).toBe(200);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES('oi','https://owner.cloudflareaccess.com','tpl-owner','Tpl@example.test','Tpl@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES('om','oi','tpl','owner',1,'now','now')`),
      DB.prepare("INSERT OR IGNORE INTO owner_business_grant_state(business_id,revision,updated_at) VALUES('tpl',1,'now')"),
      DB.prepare("INSERT OR IGNORE INTO owner_service_settings(business_id,enabled,grant_revision,updated_at) VALUES('tpl',1,1,'now')"),
    ]);
  });

  afterEach(async () => runtime?.dispose());

  it("lets the owner pick a template once, then only staff change it, keeping the owner's pick stamp", async () => {
    const before = await app.request("/owner/businesses/tpl/profile-palettes", { headers: ownerHeaders }, env);
    expect(before.status).toBe(200);
    expect(await before.json()).toMatchObject({ canChooseTemplate: true, brand: { siteTemplateId: null, ownerTemplateChosenAt: null } });
    const revision = await brandRevision();

    const unknown = await ownerPick("no-such-template", revision);
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toMatchObject({ error: "invalid_site_template" });

    const first = await ownerPick("espresso", revision);
    expect(first.status).toBe(200);
    const picked = await first.json() as { ownerTemplateChosenAt: string };
    expect(picked).toMatchObject({ siteTemplateId: "espresso", revision: revision + 1, ownerTemplateChosenAt: expect.any(String) });
    await expect(DB.prepare("SELECT entity_id FROM audit_events WHERE operation='business.site_template.owner_choose'").first())
      .resolves.toMatchObject({ entity_id: "tpl" });
    expect(await (await app.request("/owner/businesses/tpl/profile-palettes", { headers: ownerHeaders }, env)).json())
      .toMatchObject({ canChooseTemplate: false, canChoose: true, brand: { siteTemplateId: "espresso", ownerTemplateChosenAt: picked.ownerTemplateChosenAt } });

    const second = await ownerPick("classic", revision + 1);
    expect(second.status).toBe(409);
    expect(await second.json()).toMatchObject({ error: "template_already_chosen" });

    // staff: unknown id refused, a real id and null (classic) saved, omitted keeps the template; the owner's stamp never moves
    const staffUnknown = await staffBrand("no-such-template");
    expect(staffUnknown.status).toBe(400);
    expect(await staffUnknown.json()).toMatchObject({ error: "invalid_site_template" });
    const toOlive = await staffBrand("olive");
    expect(toOlive.status).toBe(200);
    expect(await toOlive.json()).toMatchObject({ siteTemplateId: "olive", ownerTemplateChosenAt: picked.ownerTemplateChosenAt });
    const kept = await staffBrand(undefined);
    expect(kept.status).toBe(200);
    expect(await kept.json()).toMatchObject({ siteTemplateId: "olive", ownerTemplateChosenAt: picked.ownerTemplateChosenAt });
    const toClassic = await staffBrand(null);
    expect(toClassic.status).toBe(200);
    expect(await toClassic.json()).toMatchObject({ siteTemplateId: null, ownerTemplateChosenAt: picked.ownerTemplateChosenAt });
    const staffRead = await staff("/admin/businesses/tpl/brand", "GET");
    expect(await staffRead.json()).toMatchObject({ siteTemplateId: null, ownerTemplateChosenAt: picked.ownerTemplateChosenAt });
    expect((await ownerPick("espresso", await brandRevision())).status).toBe(409);
  });

  it("gives an owner who used the palette pick a separate template pick", async () => {
    const palette = await app.request("/owner/businesses/tpl/palette", { method: "PUT", headers: ownerHeaders,
      body: JSON.stringify({ expectedRevision: 1, paletteId: "default" }) }, env);
    expect(palette.status).toBe(200);
    const pick = await ownerPick("espresso", await brandRevision());
    expect(pick.status).toBe(200);
    expect(await pick.json()).toMatchObject({ siteTemplateId: "espresso" });
  });

  it("serves the owner preview in both languages and keeps the route private", async () => {
    for (const lang of ["en", "ar"] as const) {
      const response = await app.request(`/owner/businesses/tpl/site-templates/espresso/preview?lang=${lang}`, { headers: ownerHeaders }, env);
      const html = await response.text();
      expect(response.status).toBe(200);
      expect(html).toContain(espresso.colors.main);
      expect(html).toContain("scrollbar-width:none");
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    expect((await app.request("/owner/businesses/tpl/site-templates/missing/preview", { headers: ownerHeaders }, env)).status).toBe(404);
    expect((await app.request("/owner/businesses/tpl/site-templates/espresso/preview", {}, env)).status).toBe(401);
    expect((await app.request("/owner/businesses/other/site-templates/espresso/preview", { headers: ownerHeaders }, env)).status).toBe(403);
    expect((await app.request("/owner/businesses/tpl/site-template-preview/espresso", { headers: ownerHeaders }, env)).status).toBe(404);
  });

  it("publishes the template with its colours, and a classic page byte for byte as before", async () => {
    const classic = await publish();
    expect(classic.snapshot.presentation.siteTemplate).toBeUndefined();
    expect(classic.snapshot.brand.siteTemplateId).toBeUndefined();
    expect(classic.html).not.toContain(espresso.colors.main);

    expect((await staffBrand("espresso")).status).toBe(200);
    const templated = await publish();
    expect(templated.snapshot.brand).toMatchObject({ siteTemplateId: "espresso" });
    expect(templated.snapshot.presentation).toMatchObject({ siteTemplate: "espresso",
      palette: { primary: espresso.colors.main, secondary: espresso.colors.accent } });
    expect(templated.snapshot.profile.presentation).toEqual(templated.snapshot.presentation);
    // the template's tokens are on the page (site-template.ts writes them as CSS variables)
    expect(templated.html).toContain(`--announcement:${espresso.tokens["--announcement"]}`);
    expect(templated.sha).not.toBe(classic.sha);

    // back to classic: the same HTML as the first publish, so a null template is the page exactly as before templates
    expect((await staffBrand(null)).status).toBe(200);
    const again = await publish();
    expect(again.snapshot.presentation.siteTemplate).toBeUndefined();
    expect(again.sha).toBe(classic.sha);
    expect(again.snapshot.presentation).toEqual(classic.snapshot.presentation);
  });
});
