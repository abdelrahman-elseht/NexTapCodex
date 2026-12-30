// The server's readers of the new plans (part 1, job 2): button presses, busy hours and the press counter on the page come with
// Pro; the AI assistant comes with Pro, and its menu and catalog photo routes also need a plan with a menu; the staff limits
// below tier 3 name tier 3.
import { readFile, readdir } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { createCashier } from "../../workers/phase1-foundation/src/domain/counter";
import { getOnboardingProgress } from "../../workers/phase1-foundation/src/domain/onboarding-progress";
import { pageOrderHours } from "../../workers/phase1-foundation/src/domain/order-hours";
import { getTrackingOptions } from "../../workers/phase1-foundation/src/domain/profile-tracking";
import { pageTapReport, rollupTaps } from "../../workers/phase1-foundation/src/domain/taps";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrationDirectory = "infra/cloudflare/d1/migrations";
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const signedIn = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test" };
const owner = { ...signedIn, "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const base = "/owner/businesses/nb/pages/np";
const ids = { businessId: "nb", pageId: "np" };

let runtime: Miniflare;
let env: Env;

beforeEach(async () => {
  runtime = new Miniflare(convertV4MiniflareOptions({
    script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "plans-part1-readers" },
    r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
  }));
  const DB = await runtime.getD1Database("DB") as unknown as Env["DB"];
  for (const name of (await readdir(migrationDirectory)).filter((file) => file.endsWith(".sql")).sort()) {
    const source = (await readFile(`${migrationDirectory}/${name}`, "utf8")).replace(/^\s*--.*$/gm, "");
    for (const sql of source.split(";").map((part) => part.trim()).filter(Boolean)) {
      if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(sql)) await DB.prepare(sql).run();
    }
  }
  await DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')").run();
  env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
    PUBLIC_OUTPUT: await runtime.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
    PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
    LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
    ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
    OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience" };
  await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nb", name: "Readers", imagePlanTier: "T3" }) }, env);
  await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "en",
    templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
  await DB.batch([
    DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
      VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
    DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
      VALUES ('om','oi','nb','owner',3,'now','now')`),
  ]);
});
afterEach(async () => { await runtime?.dispose(); });

const setPlan = (tier: number, pro: boolean) => env.DB.prepare("UPDATE businesses SET plan_tier=?,plan_pro=? WHERE id='nb'").bind(`T${tier}`, Number(pro)).run();
const text = async (path: string, headers: Record<string, string>) => {
  const answer = await app.request(path, { headers }, env);
  expect(answer.status, path).toBe(200);
  return answer.text();
};
async function publish(operationId: string): Promise<string> {
  const answer = await app.request("/admin/businesses/nb/pages/np/publish", { method: "POST", headers: staff,
    body: JSON.stringify({ expectedDraftRevision: 1, operationId, idempotencyKey: operationId }) }, env);
  expect(answer.status).toBe(200);
  const { htmlKey } = await answer.json() as { htmlKey: string };
  return (await (await env.PUBLIC_OUTPUT.get(htmlKey))!.text());
}

describe("button presses and busy hours are Pro", () => {
  it("puts the press counter on a T1 Pro page and not on a T3 page without Pro", async () => {
    await setPlan(1, true);
    const counted = [await publish("t1-pro"), await text("/local/preview/np", staff), await text(`${base}/preview?view=customer`, signedIn)];
    for (const html of counted) expect(html).toContain("data-analytics-action=");
    expect(counted[0]).toContain('<script data-p="np">');
    await setPlan(3, false);
    const plain = [await publish("t3-no-pro"), await text("/local/preview/np", staff), await text(`${base}/preview?view=customer`, signedIn)];
    for (const html of plain) expect(html).not.toContain("data-analytics-action=");
    expect(plain[0]).not.toContain('<script data-p="');
  });

  it("refuses the report, the names and busy hours without Pro, and counts only Pro pages", async () => {
    const query = async () => [];
    const rollup = () => rollupTaps({ DB: env.DB, TAPS_DATASET: "nextap_test_taps" }, Date.parse("2026-12-30T12:00:00Z"), query);
    const need = { requiredTier: 1, requiredPro: true };

    await setPlan(3, false);
    expect(await pageTapReport(env.DB, { ...ids, lastDays: 7 })).toMatchObject({ status: "not_in_plan", ...need });
    expect(await pageOrderHours(env.DB, { ...ids, lastDays: 7 })).toMatchObject({ status: "not_in_plan", ...need });
    expect(await getTrackingOptions(env.DB, ids)).toEqual({ enabled: false, ...need, groups: [] });
    expect(await rollup()).toEqual([]);

    await setPlan(1, true);
    expect(await pageTapReport(env.DB, { ...ids, lastDays: 7 })).toMatchObject({ status: "available" });
    expect(await pageOrderHours(env.DB, { ...ids, lastDays: 7 })).toMatchObject({ status: "available" });
    expect(await getTrackingOptions(env.DB, ids)).toMatchObject({ enabled: true, requiredTier: 1 });
    expect((await rollup()).length).toBeGreaterThan(0);
  });
});

describe("the AI assistant is Pro", () => {
  const post = async (path: string, body: unknown = {}) => {
    const answer = await app.request(`${base}/onboarding/${path}`, { method: "POST", headers: owner, body: JSON.stringify(body) }, env);
    return { status: answer.status, body: await answer.json() as Record<string, unknown> };
  };
  const menuRoutes = ["menu", "menu/suggest", "menu/prep-times", "menu/finish", "photos", "photos/same"];
  const pageRoutes = ["brand", "brand/finish", "profile"];
  const servicePhotos = { target: { kind: "services" } };

  it("refuses every AI route without Pro", async () => {
    await setPlan(3, false);
    for (const path of [...menuRoutes, ...pageRoutes]) {
      expect(await post(path), path).toMatchObject({ status: 403, body: { error: "feature_not_entitled", feature: "aiOnboarding", requiredPro: true } });
    }
    expect(await post("photos", servicePhotos)).toMatchObject({ status: 403, body: { feature: "aiOnboarding" } });
    expect((await getOnboardingProgress(env.DB, ids, true)).aiAvailable).toBe(false);
  });

  it("opens the page routes on T1 Pro and keeps the menu and catalog photo routes shut", async () => {
    await setPlan(1, true);
    for (const path of pageRoutes) expect((await post(path)).status, path).not.toBe(403);
    expect((await post("photos", servicePhotos)).status).not.toBe(403);
    for (const path of menuRoutes) {
      expect(await post(path), path).toMatchObject({ status: 403, body: { error: "feature_not_entitled", feature: "catalog", requiredTier: 2 } });
    }
    expect((await getOnboardingProgress(env.DB, ids, true)).aiAvailable).toBe(true);
    await setPlan(2, true);
    for (const path of menuRoutes) expect((await post(path)).status, path).not.toBe(403);
  });
});

describe("staff limits below tier 3", () => {
  it("names tier 3 and keeps the codes open apps know", async () => {
    const now = "2026-12-30T00:00:00Z";
    await createCashier(env.DB, "nb", { name: "Sara", role: "cashier", pin: "1111" }, now, true);
    await expect(createCashier(env.DB, "nb", { name: "Omar", role: "cashier", pin: "2222" }, now, true))
      .rejects.toMatchObject({ code: "one_per_role_below_tier_4", details: { feature: "staffExtras", requiredTier: 3 } });
  });
});
