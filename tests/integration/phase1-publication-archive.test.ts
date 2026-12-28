// Old publications' snapshots move to R2 and come back whole on a rollback (domain/publication-archive.ts).
import { readFile, readdir } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app, { scheduled } from "../../workers/phase1-foundation/src/index";
import { WIFI_LEAD_EXPIRY_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import { archiveOldSnapshots } from "../../workers/phase1-foundation/src/domain/publication-archive";
import type { Env } from "../../workers/phase1-foundation/src/env";

const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const profile = { language: "en", direction: "ltr", brandName: "Cold", businessName: "Cold", logo: { src: "logo.svg", alt: "Cold" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" }, actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "قهوة ".repeat(200) }, gallery: [], socialLinks: [], openingHours: [], branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Cold" } };
const base = "/admin/businesses/cold-business/pages/cold-page";

let runtime: Miniflare, env: Env;
type Row = { id: string; version: number; json: string };
const rows = async () => (await env.DB.prepare("SELECT id,version,snapshot_json AS json FROM page_publications ORDER BY version").all<Row>()).results;
const request = (path: string, body: unknown) => app.request(path, { method: "POST", headers, body: JSON.stringify(body) }, env);
const rollback = (publicationId: string, expectedVersion: number, id: string) => request(`${base}/rollback`, { publicationId, expectedVersion, operationId: id, idempotencyKey: id });
const live = async () => (await env.DB.prepare("SELECT a.version,a.snapshot_json AS json FROM business_pages p JOIN page_publications a ON a.id=p.published_publication_id").first<Row>())!;

beforeAll(async () => {
  runtime = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "cold" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
  const DB = await runtime.getD1Database("DB");
  for (const name of (await readdir("infra/cloudflare/d1/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
    const source = (await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8")).replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter((part) => part && !/^PRAGMA\s+foreign_keys/i.test(part));
    await DB.batch(source.map((sql) => DB.prepare(sql)));
  }
  await DB.prepare("INSERT INTO staff_identities (subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'2026-11-30T00:00:00Z','2026-11-30T00:00:00Z')").run();
  env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB, PUBLIC_OUTPUT: await runtime.getR2Bucket("PUBLIC_OUTPUT"),
    PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"), LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"), ASSETS: { fetch: async () => new Response("missing", { status: 404 }) } } as unknown as Env;
  expect((await request("/admin/businesses", { businessId: "cold-business", name: "Cold", imagePlanTier: "T2" })).status).toBe(201);
  expect((await request("/admin/businesses/cold-business/pages", { pageId: "cold-page", title: "Cold", slug: "cold", language: "en", templateId: "profile-default", initialProfile: profile })).status).toBe(201);
  for (let index = 1; index <= 6; index += 1) {
    const published = await request(`${base}/publish`, { expectedDraftRevision: 1, operationId: `publish-${index}`, idempotencyKey: `publish-${index}` });
    expect(published.status, await published.clone().text()).toBe(200);
  }
});
afterAll(async () => { await runtime?.dispose(); });

describe("old publications' snapshots", () => {
  it("leave D1 in the hourly run, keep the live one and the newest three, and come back whole on a rollback", async () => {
    const before = await rows();
    expect(before).toHaveLength(6);
    await scheduled({ cron: WIFI_LEAD_EXPIRY_CRON, scheduledTime: Date.parse("2026-12-28T10:00:00Z"), noRetry: () => undefined } as never, env, { waitUntil: async (work: Promise<unknown>) => { await work; } } as never);
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (let i = 0; i < 100 && (await rows()).filter((row) => row.json.includes('"archived"')).length < 3; i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
    const after = await rows();
    expect(after.map((row) => row.json.includes('"archived"'))).toEqual([true, true, true, false, false, false]);
    expect(after.slice(3)).toEqual(before.slice(3));
    expect(after[0]!.json.length).toBeLessThan(400);
    // a second run finds nothing to do
    expect(await archiveOldSnapshots(env)).toBe(0);

    expect((await rollback(before[0]!.id, 6, "back-1")).status).toBe(200);
    expect(await live()).toEqual({ version: 1, json: before[0]!.json });
    // the version that is live now stays whole though it is the oldest
    expect(await archiveOldSnapshots(env)).toBe(0);
    expect((await live()).json).toBe(before[0]!.json);
  });

  it("never makes a version live whose stored copy is damaged or gone", async () => {
    const [, second, third] = await rows();
    const key = (JSON.parse(second!.json) as { archived: string }).archived;
    await env.PRIVATE_MEDIA.put(key, "damaged");
    expect((await rollback(second!.id, 1, "back-2")).status).toBe(502);
    await env.PRIVATE_MEDIA.delete((JSON.parse(third!.json) as { archived: string }).archived);
    expect((await rollback(third!.id, 1, "back-3")).status).toBe(502);
    expect((await live()).version).toBe(1);
  });

  it("keeps a snapshot in D1 when its copy does not read back, and when the version went live meanwhile", async () => {
    const versions = await rows();
    // version 1 is live; back to 6, so 1 is old again
    expect((await rollback(versions[5]!.id, 1, "back-6")).status).toBe(200);
    const bucket = env.PRIVATE_MEDIA;
    const broken = { ...env, PRIVATE_MEDIA: new Proxy(bucket, { get: (target, key) => key === "get" ? async () => null : (Reflect.get(target, key) as (...args: unknown[]) => unknown).bind(target) }) } as Env;
    await expect(archiveOldSnapshots(broken)).rejects.toThrow("publication_snapshot_copy_failed");
    expect((await rows())[0]).toEqual(versions[0]);
    // staff roll back to it between the cleanup's copy and its write
    const racing = { ...env, PRIVATE_MEDIA: new Proxy(bucket, { get: (target, key) => {
      const method = (Reflect.get(target, key) as (...args: unknown[]) => unknown).bind(target);
      return key === "put" ? async (...args: unknown[]) => { expect((await rollback(versions[0]!.id, 6, "back-race")).status).toBe(200); return method(...args); } : method;
    } }) } as Env;
    expect(await archiveOldSnapshots(racing)).toBe(0);
    expect(await live()).toEqual({ version: 1, json: versions[0]!.json });
  });
});
