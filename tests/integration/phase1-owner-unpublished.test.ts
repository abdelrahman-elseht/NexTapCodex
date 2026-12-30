// The owner's draft read says whether customers are behind: what turns the Publish button on in Pages.
import { readFile, readdir } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import { readOwnerHome } from "../../workers/phase1-foundation/src/domain/owner-home";
import { getOwnerDraftPage } from "../../workers/phase1-foundation/src/domain/owner-pages";
import type { Env } from "../../workers/phase1-foundation/src/env";

const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const profile = {
  language: "en", direction: "ltr", brandName: "Waiting Studio", businessName: "Waiting Studio",
  logo: { src: "logo.svg", alt: "Studio" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Synthetic test" }, gallery: [], socialLinks: [],
  openingHours: [{ day: "Monday", hours: "10:30–20:30" }],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Studio" },
};

describe("unpublished changes", () => {
  let runtime: Miniflare | undefined;
  afterEach(async () => runtime?.dispose());

  it("is true until the page is published, and again after anything the live page does not have", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "owner-unpublished" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await runtime.getD1Database("DB");
    for (const name of (await readdir("infra/cloudflare/d1/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await runtime.getR2Bucket("PUBLIC_OUTPUT"), PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"),
      ASSETS: { fetch: async () => new Response("missing", { status: 404 }) },
    } as unknown as Env;
    const post = (path: string, body: unknown) => app.request(path, { method: "POST", headers, body: JSON.stringify(body) }, env);
    const waiting = async () => (await getOwnerDraftPage(env.DB, { businessId: "wait-business", pageId: "wait-page" })).unpublishedChanges;
    // Home reads the same rule, only for a live page.
    const home = async () => (await readOwnerHome(env.DB, { history: async () => [] },
      { businessId: "wait-business", pageId: "wait-page", identityId: "none", demoOwner: true, now: new Date() })).unpublished;
    let publishes = 0;
    const publish = async () => {
      publishes += 1;
      const page = await DB.prepare("SELECT draft_revision AS revision FROM business_pages WHERE id='wait-page'").first<{ revision: number }>();
      const answer = await post("/admin/businesses/wait-business/pages/wait-page/publish",
        { expectedDraftRevision: page!.revision, operationId: `publish-${publishes}`, idempotencyKey: `publish-${publishes}` });
      expect(answer.status, await answer.clone().text()).toBe(200);
    };

    expect((await post("/admin/businesses", { businessId: "wait-business", name: "Waiting business", imagePlanTier: "T3" })).status).toBe(201);
    await env.DB.prepare("UPDATE businesses SET plan_pro=1 WHERE id='wait-business'").run();
    expect((await post("/admin/businesses/wait-business/pages", { pageId: "wait-page", title: "Waiting page",
      slug: "wait-page", language: "en", templateId: "profile-default", initialProfile: profile })).status).toBe(201);
    expect(await waiting()).toBe(true);
    expect(await home()).toBe(false);
    await publish();
    expect(await waiting()).toBe(false);
    expect(await home()).toBe(false);

    // Today's news reads the news guests have, which an edit that waits for Publish does not change.
    const news = async () => (await getOwnerDraftPage(env.DB, { businessId: "wait-business", pageId: "wait-page" })).publishedUpdate;
    const setNews = (message: string) => DB.prepare("UPDATE page_sections SET content_json=json_set(content_json,'$.update',json(?)) WHERE page_id='wait-page' AND section_kind='profile-view'")
      .bind(JSON.stringify({ label: "", age: "", message })).run();
    await setNews("Fresh bread");
    await publish();
    await setNews("");
    expect(await news()).toMatchObject({ message: "Fresh bread" });
    await publish();
    expect(await news()).toMatchObject({ message: "" });

    // A saved edit the live page does not have.
    await DB.prepare("UPDATE page_sections SET content_json=json_set(content_json,'$.location','Elsewhere') WHERE page_id='wait-page' AND section_kind='profile-view'").run();
    expect(await waiting()).toBe(true);
    await publish();
    expect(await waiting()).toBe(false);

    // The stamps line is carried by the page from its last publish.
    await DB.prepare("INSERT INTO loyalty_programs (business_id,enabled,updated_at) VALUES ('wait-business',1,'2999-01-01T00:00:00.000Z')").run();
    expect(await waiting()).toBe(true);
    // Home says it too: its own shorter rule used to miss this.
    expect(await home()).toBe(true);
    await DB.prepare("UPDATE loyalty_programs SET updated_at='2000-01-01T00:00:00.000Z'").run();
    expect(await waiting()).toBe(false);

    // So is the visitor Wi-Fi form.
    await DB.prepare("INSERT INTO wifi_forms (id,page_id,updated_at) VALUES ('form','wait-page','2999-01-01T00:00:00.000Z')").run();
    expect(await waiting()).toBe(true);

    // A page NexTap temporarily disabled is off for customers, so Home says so, also while a planned closing runs.
    const status = async () => {
      const read = await readOwnerHome(env.DB, { history: async () => [] },
        { businessId: "wait-business", pageId: "wait-page", identityId: "none", demoOwner: true, now: new Date() });
      return { live: read.live, takenDown: read.takenDown };
    };
    expect(await status()).toEqual({ live: true, takenDown: false });
    expect((await post("/admin/businesses/wait-business/pages/wait-page/availability", 
      { state: "unavailable", reason: "Test", operationId: "hide", idempotencyKey: "hide" })).status).toBe(204);
    expect(await status()).toEqual({ live: false, takenDown: true });
    await DB.prepare(`INSERT INTO page_schedules (id,page_id,schedule_kind,state,timezone,starts_at_utc,ends_at_utc,draft_json,published_json,created_at,updated_at)
      VALUES ('closed','wait-page','availability_override','active','Africa/Cairo','2000-01-01T00:00:00.000Z','2999-01-01T00:00:00.000Z',
        '{"state":"closed"}','{"state":"closed"}','2000-01-01T00:00:00.000Z','2000-01-01T00:00:00.000Z')`).run();
    expect(await status()).toEqual({ live: false, takenDown: true });
  });
});
