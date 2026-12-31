import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { previewPageHtml, type PreviewContext } from "../../workers/phase1-foundation/src/domain/preview-page";
import { normalizeProfileModel } from "../../apps/owner/screens/live-editor/profile-normalize";
// Covers the in-browser preview's contract: GET .../preview/context plus the draft, drawn by domain/preview-page.ts previewPageHtml, gives the very
// HTML the Worker's own preview route returns (customer view, another style, the other language), so the two can never show a different page.

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const base = "/owner/businesses/nb/pages/np";
const signedIn = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test" };
const fences = { "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };

describe("owner preview drawn from its context", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-preview-context" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')").run();
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience" };
    await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nb", name: "New business", imagePlanTier: "T2" }) }, env);
    await env.DB.prepare("UPDATE businesses SET plan_pro=1 WHERE id='nb'").run();
    await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','nb','owner',3,'now','now')`),
    ]);
  });

  afterEach(async () => { await miniflare?.dispose(); });

  const get = async (path: string) => app.request(path, { headers: { ...signedIn, ...fences } }, env);
  const draftContent = async () => ((await (await get(`${base}/draft`)).json()) as { sections: Array<{ kind: string; content: Record<string, unknown> }> }).sections.find((section) => section.kind === "profile-view")!.content;

  it("draws the same page as the Worker's preview, in the customer view, another style and the other language", async () => {
    // a bilingual draft with the language switch on, so the other language is a real case
    const content = { ...await draftContent(), languageSwitch: true };
    const revision = ((await (await get(`${base}/draft`)).json()) as { draftRevision: number }).draftRevision;
    const saved = await app.request(`${base}/sections/profile-view`, { method: "PUT", headers: { ...signedIn, ...fences }, body: JSON.stringify({ expectedRevision: revision, content }) }, env);
    expect(saved.status).toBe(200);
    const contextAnswer = await get(`${base}/preview/context?view=customer`);
    expect(contextAnswer.status).toBe(200);
    expect(contextAnswer.headers.get("cache-control")).toBe("private, no-store");
    const context = await contextAnswer.json() as PreviewContext;
    const stored = await draftContent();
    for (const query of ["", "&template=olive", "&lang=ar", "&lang=en"]) {
      const worker = await (await get(`${base}/preview?view=customer${query}`)).text();
      const params = new URLSearchParams(query.slice(1));
      const browser = previewPageHtml(stored, context, { customer: true, lang: params.get("lang"), template: params.get("template") });
      expect(browser, query).toBe(worker);
    }
  });

  it("draws the owner's unsaved draft as the Worker draws it once that draft is saved", async () => {
    // the wizard holds the draft as its normalized model and draws it before any save; the Worker must show the same page after the save
    const model = normalizeProfileModel({ ...await draftContent(), businessName: "Griffin Cafe", languageSwitch: true }, "ltr");
    const context = await (await get(`${base}/preview/context?view=customer`)).json() as PreviewContext;
    const drawn = ["", "olive"].map((template) => previewPageHtml(model as never, context, { customer: true, lang: null, template: template || null }));
    const revision = ((await (await get(`${base}/draft`)).json()) as { draftRevision: number }).draftRevision;
    const saved = await app.request(`${base}/sections/profile-view`, { method: "PUT", headers: { ...signedIn, ...fences }, body: JSON.stringify({ expectedRevision: revision, content: model }) }, env);
    expect(saved.status).toBe(200);
    expect(drawn[0]).toContain("Griffin Cafe");
    expect(drawn[0]).toBe(await (await get(`${base}/preview?view=customer`)).text());
    expect(drawn[1]).toBe(await (await get(`${base}/preview?view=customer&template=olive`)).text());
  });

  it("adds the preview-at-an-hour script and the menu's times to the customer view of a tier 3 menu with times, and nowhere else", async () => {
    await env.DB.prepare("UPDATE businesses SET plan_tier='T3' WHERE id='nb'").run();
    await env.DB.prepare("UPDATE business_pages SET timezone='Asia/Dubai' WHERE id='np'").run();
    const menu = await (await get(`${base}/catalog`)).json() as { revision: number };
    const saved = await app.request(`${base}/catalog`, { method: "PUT", headers: { ...signedIn, ...fences }, body: JSON.stringify({ expectedRevision: menu.revision,
      categories: [{ id: "eggs", title: { en: "Eggs" }, position: 0, times: ["b"] }],
      products: [{ id: "toast", productCode: "toast", title: { en: "Toast" }, options: [], priceMinor: 5000, visible: true, priceVisible: true, categoryIds: ["eggs"], position: 0 }],
      menuTimes: [{ id: "b", name: { en: "Breakfast" }, hours: [[480, 720]] }, { id: "n", name: { en: "Nobody" }, hours: [[60, 120]] }] }) }, env);
    expect(saved.status).toBe(200);
    const script = '<script src="/profile-assets/editor/menu-times-preview.js" defer></script>';
    const html = await (await get(`${base}/preview?view=customer`)).text();
    expect(html).toContain(script);
    expect(html).toContain('"menuTimeZone":"Asia/Dubai"');
    expect(html).toContain('"Breakfast"');
    expect(html).not.toContain('"Nobody"');   // publishing drops a time nothing follows
    expect(await (await get(`${base}/preview`)).text()).not.toContain("menu-times-preview");
    await env.DB.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='nb'").run();
    const tier2 = await (await get(`${base}/preview?view=customer`)).text();
    expect(tier2).not.toContain("menu-times-preview");
    expect(tier2).not.toContain("menuTimes");
  });

  it("refuses the context to someone without the page, as the preview itself does", async () => {
    const stranger = await app.request(`${base}/preview/context?view=customer`, { headers: { "x-local-test-owner": "someone-else", "x-local-test-owner-email": "else@example.test" } }, env);
    expect([401, 403]).toContain(stranger.status);
  });
});
