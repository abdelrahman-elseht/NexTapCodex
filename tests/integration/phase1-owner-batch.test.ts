import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
// Covers POST /owner/batch: one Worker request carrying the wizard's opening reads and its step-change saves, each part answered exactly as
// the route would answer it alone (auth, fences, validation, 409s), writes in order, and the paths a part may not reach.

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const base = "/owner/businesses/nb/pages/np";
const signedIn = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test" };
const fences = { "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
type Answer = { status: number; headers: Record<string, string>; body: unknown };

describe("owner batch", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-owner-batch" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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

  const batch = async (parts: unknown[], headers: Record<string, string> = signedIn) => {
    const response = await app.request("/owner/batch", { method: "POST", headers, body: JSON.stringify({ parts }) }, env);
    return { status: response.status, parts: response.status === 200 ? (await response.json() as { parts: Answer[] }).parts : [] };
  };
  const alone = async (method: string, path: string, body?: unknown) => {
    const response = await app.request(path, { method, headers: { ...signedIn, ...fences }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
    return { status: response.status, body: await response.json() as unknown };
  };

  it("answers the opening reads in one request, each as the route alone answers it", async () => {
    const paths = [`${base}/onboarding/progress`, `${base}/draft`, `${base}/catalog`, `${base}/order-modes`, `${base}/wifi-network`, "/owner/businesses/nb/profile-palettes"];
    const result = await batch(paths.map((path) => ({ method: "GET", path, headers: fences })));
    expect(result.status).toBe(200);
    expect(result.parts).toHaveLength(paths.length);
    for (const [index, path] of paths.entries()) {
      const single = await alone("GET", path);
      expect(result.parts[index]!.status).toBe(single.status);
      expect(result.parts[index]!.body).toEqual(single.body);
    }
    // the fences come back per part, so the app learns them as from separate requests
    expect(Object.keys(result.parts[1]!.headers).some((name) => name.startsWith("x-owner-"))).toBe(true);
  });

  it("runs writes in order and answers a stale draft save with its own 409", async () => {
    const draft = (await alone("GET", `${base}/draft`)).body as { draftRevision: number; sections: Array<{ kind: string; content: Record<string, unknown> }> };
    const content = { ...draft.sections.find((section) => section.kind === "profile-view")!.content, businessName: "Batch Cafe" };
    const result = await batch([
      { method: "PUT", path: `${base}/onboarding/progress`, headers: fences, body: { merge: true, step: "quick" } },
      { method: "PUT", path: `${base}/sections/profile-view`, headers: fences, body: { expectedRevision: draft.draftRevision, content } },
      { method: "PUT", path: `${base}/sections/profile-view`, headers: fences, body: { expectedRevision: draft.draftRevision, content } },
      { method: "GET", path: `${base}/onboarding/progress`, headers: fences },
    ]);
    expect(result.parts.map((part) => part.status)).toEqual([200, 200, 409, 200]);
    expect((result.parts[3]!.body as { step: string }).step).toBe("quick");
    const saved = (await alone("GET", `${base}/draft`)).body as { sections: Array<{ kind: string; content: { businessName: string } }> };
    expect(saved.sections.find((section) => section.kind === "profile-view")!.content.businessName).toBe("Batch Cafe");
  });

  it("runs the AI suggestions that save nothing beside each other and answers each as the route alone does", async () => {
    const result = await batch([
      { method: "POST", path: `${base}/onboarding/menu/prep-times`, headers: fences, body: { sections: [{ key: "c1", title: "Coffee", items: ["Latte"] }] } },
      { method: "POST", path: `${base}/onboarding/menu/suggest`, headers: fences, body: { categories: [], languages: ["en"], addOns: true, descriptions: false } },
    ]);
    expect(result.status).toBe(200);
    const alonePrep = await alone("POST", `${base}/onboarding/menu/prep-times`, { sections: [{ key: "c1", title: "Coffee", items: ["Latte"] }] });
    expect(result.parts[0]!.status).toBe(alonePrep.status);
    expect(result.parts[0]!.body).toEqual(alonePrep.body);
  });

  it("keeps each part's own authorization: a stranger gets the route's 401 or 403, not data", async () => {
    const stranger = { "content-type": "application/json", "x-local-test-owner": "someone-else", "x-local-test-owner-email": "else@example.test" };
    const result = await batch([{ method: "GET", path: `${base}/draft`, headers: fences }], stranger);
    expect([401, 403]).toContain(result.parts[0]!.status);
    expect(JSON.stringify(result.parts[0]!.body)).not.toContain("Northside");
  });

  it("refuses previews, uploads, the batch itself, other methods, paths outside the owner app and too many parts", async () => {
    for (const part of [
      { method: "GET", path: `${base}/preview?view=customer` },
      { method: "GET", path: `${base}/preview/media/x.avif` },
      { method: "PUT", path: `${base}/media` },
      { method: "PUT", path: "/owner/batch" },
      { method: "POST", path: `${base}/publish` },
      { method: "POST", path: `${base}/onboarding/menu` },
      { method: "POST", path: `${base}/onboarding/photos` },
      { method: "DELETE", path: `${base}/draft` },
      { method: "GET", path: "/admin/businesses" },
      { method: "GET", path: `/owner/../admin/businesses` },
    ]) expect((await batch([part])).status).toBe(400);
    expect((await batch(Array.from({ length: 17 }, () => ({ method: "GET", path: `${base}/draft` })))).status).toBe(400);
  });

  it("refuses a batch from another site before anything runs", async () => {
    const response = await app.request("/owner/batch", { method: "POST", headers: { ...signedIn, "sec-fetch-site": "cross-site" },
      body: JSON.stringify({ parts: [{ method: "PUT", path: `${base}/onboarding/progress`, body: { merge: true, step: "quick" } }] }) }, env);
    expect(response.status).toBe(403);
  });
});
