// The plan core of NexTap plans, part 1 (owner, 2026-12-30): migration 0062 moves the four old plans to three with Pro as its
// own switch, the six plans give what the owner's table says, and staff change the tier and Pro in one step.
import { readFile, readdir } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import type { DomainError } from "../../workers/phase1-foundation/src/domain/errors";
import { getEntitlements, planFeatures, planHasProFeature, proFeatureNeed, proFeatures, requireBusinessProFeature, requireFeature,
  requireProFeature, tierHasFeature } from "../../workers/phase1-foundation/src/domain/entitlements";

const migrationDirectory = "infra/cloudflare/d1/migrations";
const publicFolder = new URL("../../workers/phase1-foundation/public", import.meta.url);
const now = "2026-12-30T00:00:00Z";
const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const profile = {
  language: "en", direction: "ltr", brandName: "Plan Cafe", businessName: "Plan Cafe",
  logo: { src: "logo.svg", alt: "Plan Cafe" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Plan test" }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Plan Cafe" },
};

interface PlanAnswer {
  tier: number | null; planTier: string | null; pro: boolean; revision: number;
  imageLimit: number | null; itemLimit: number | null; choiceLimit: number | null; answerLimit: number | null;
  entitlements: { features: Record<string, boolean> } | null;
  featureTiers: Record<string, number>; proFeatureTiers: Record<string, number>; proFeatures: Record<string, boolean>;
  republished?: Array<{ pageId: string; republished: boolean }>;
}

let runtime: Miniflare;
let DB: Env["DB"];

beforeEach(async () => {
  runtime = new Miniflare(convertV4MiniflareOptions({
    script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "plans-part1-core" },
    r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
  }));
  DB = await runtime.getD1Database("DB") as unknown as Env["DB"];
});
afterEach(async () => { await runtime?.dispose(); });

async function migrate(keep: (name: string) => boolean): Promise<void> {
  for (const name of (await readdir(migrationDirectory)).filter((file) => file.endsWith(".sql") && keep(file)).sort()) {
    const source = (await readFile(`${migrationDirectory}/${name}`, "utf8")).replace(/^\s*--.*$/gm, "");
    for (const sql of source.split(";").map((part) => part.trim()).filter(Boolean)) {
      if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(sql)) await DB.prepare(sql).run();
    }
  }
}

describe("migration 0062: four old plans become three with Pro", () => {
  it("moves each business once, turns Pro on for all of them, and leaves a new one without it", async () => {
    await migrate((name) => name < "0062");
    const add = (id: string, tier: string, status = "active") => DB.prepare(
      "INSERT INTO businesses (id, name, status, plan_tier, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, id, status, tier, now, now).run();
    await add("old-1", "T1"); await add("old-2", "T2"); await add("old-3", "T3"); await add("old-4", "T4"); await add("old-4-off", "T4", "inactive");
    await migrate((name) => name >= "0062");
    await add("fresh", "T2");
    const rows = await DB.prepare("SELECT id, plan_tier AS tier, plan_pro AS pro FROM businesses ORDER BY id").all<{ id: string; tier: string; pro: number }>();
    expect(rows.results).toEqual([
      { id: "fresh", tier: "T2", pro: 0 },
      { id: "old-1", tier: "T1", pro: 1 },
      { id: "old-2", tier: "T2", pro: 1 },
      { id: "old-3", tier: "T2", pro: 1 },
      { id: "old-4", tier: "T3", pro: 1 },
      { id: "old-4-off", tier: "T3", pro: 1 },
    ]);
    await expect(DB.prepare("UPDATE businesses SET plan_pro = 2 WHERE id = 'fresh'").run()).rejects.toThrow();
  });
});

describe("the six plans", () => {
  const fromT2 = ["catalog", "cart", "offers", "groupOrders", "waiterScan", "cashierRing"] as const;
  const fromT3 = ["loyalty", "staffExtras", "regulars", "menuTimes"] as const;

  it("gives each tier its features and limits", () => {
    expect(getEntitlements("T1")).toMatchObject({ maxPageImages: 35, maxItems: 0, maxItemChoices: 0, maxChoiceAnswers: 0 });
    expect(getEntitlements("T2")).toMatchObject({ maxPageImages: 120, maxItems: 60, maxItemChoices: 3, maxChoiceAnswers: 20 });
    expect(getEntitlements("T3")).toMatchObject({ maxPageImages: null, maxItems: 300, maxItemChoices: null, maxChoiceAnswers: null });
    for (const feature of fromT2) expect([1, 2, 3].map((tier) => tierHasFeature(`T${tier}`, feature)), feature).toEqual([false, true, true]);
    for (const feature of fromT3) expect([1, 2, 3].map((tier) => tierHasFeature(`T${tier}`, feature)), feature).toEqual([false, false, true]);
  });

  it("gives the Pro features only with Pro, each from its own tier", () => {
    const from = { analyticsPack: 1, aiOnboarding: 1, fullSales: 2, guestAdvice: 3, telegramBot: 3 } as const;
    for (const feature of Object.keys(from) as Array<keyof typeof from>) {
      for (const tier of [1, 2, 3]) {
        expect(planHasProFeature(`T${tier}`, false, feature), `${feature} on ${tier}`).toBe(false);
        expect(planHasProFeature(`T${tier}`, 0, feature), `${feature} on ${tier}`).toBe(false);
        expect(planHasProFeature(`T${tier}`, true, feature), `${feature} on ${tier} Pro`).toBe(tier >= from[feature]);
        expect(planHasProFeature(`T${tier}`, 1, feature), `${feature} on ${tier} Pro`).toBe(tier >= from[feature]);
      }
    }
  });

  it("no longer knows tier 4, and gives an unknown tier nothing", () => {
    for (const tier of ["T4", null, undefined]) {
      expect(() => getEntitlements(tier)).toThrow("image_plan_unconfigured");
      for (const feature of planFeatures) expect(tierHasFeature(tier, feature), `${feature} on ${tier}`).toBe(false);
      for (const feature of proFeatures) expect(planHasProFeature(tier, true, feature), `${feature} on ${tier}`).toBe(false);
    }
  });

  it("says what a refused plan is missing: the tier, Pro, or both", () => {
    expect(proFeatureNeed("T3", true, "telegramBot")).toBeNull();
    expect(proFeatureNeed("T3", false, "telegramBot")).toEqual({ requiredTier: 3, requiredPro: true });
    expect(proFeatureNeed("T2", true, "telegramBot")).toEqual({ requiredTier: 3 });
    expect(proFeatureNeed("T1", false, "telegramBot")).toEqual({ requiredTier: 3, requiredPro: true });
    const refusal = (run: () => void) => { try { run(); } catch (error) { return error as DomainError; } throw new Error("not refused"); };
    expect(refusal(() => requireFeature("T2", "loyalty"))).toMatchObject({ code: "feature_not_entitled", status: 403 });
    expect(refusal(() => requireFeature("T2", "loyalty")).details).toEqual({ feature: "loyalty", requiredTier: 3 });
    expect(refusal(() => requireProFeature("T2", 0, "fullSales"))).toMatchObject({ code: "feature_not_entitled", status: 403 });
    expect(refusal(() => requireProFeature("T2", 0, "fullSales")).details).toEqual({ feature: "fullSales", requiredTier: 2, requiredPro: true });
  });
});

describe("staff change the tier and Pro", () => {
  let env: Env;
  const request = (path: string, method = "GET", body?: unknown) => app.request(path, {
    method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
  const create = async (id: string, tier: string, extra: Record<string, unknown> = {}) => {
    const created = await request("/admin/businesses", "POST", { businessId: id, name: id, imagePlanTier: tier, ...extra });
    expect(created.status, await created.clone().text()).toBe(201);
  };
  const planPath = (id: string) => `/admin/businesses/${id}/plan-tier`;
  const plan = async (id: string) => await (await request(planPath(id))).json() as PlanAnswer;
  const change = async (id: string, body: Record<string, unknown>) => {
    const changed = await request(planPath(id), "PUT", { reason: "Plan change test", ...body });
    expect(changed.status, await changed.clone().text()).toBe(200);
    return await changed.json() as PlanAnswer;
  };
  const audits = async (id: string) => (await DB.prepare(`SELECT metadata_json AS json FROM audit_events
    WHERE business_id = ? AND operation = 'business.plan_tier.change' ORDER BY json_extract(metadata_json, '$.revision')`).bind(id).all<{ json: string }>())
    .results.map(({ json }) => JSON.parse(json) as unknown);

  beforeEach(async () => {
    await migrate(() => true);
    await DB.prepare("INSERT INTO staff_identities (subject, role, active, created_at, updated_at) VALUES ('test-admin', 'administrator', 1, ?, ?)").bind(now, now).run();
    await DB.prepare("INSERT INTO staff_slug_capabilities (subject, granted_by, granted_at) VALUES ('test-admin', 'test-admin', ?)").bind(now).run();
    const ASSETS = { fetch: async (input: string) => {
      try { return new Response(await readFile(new URL(`.${new URL(input).pathname}`, `${publicFolder.href}/`))); }
      catch { return new Response("missing", { status: 404 }); }
    } };
    env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB, ASSETS,
      PUBLIC_OUTPUT: await runtime.getR2Bucket("PUBLIC_OUTPUT"), PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"),
    } as unknown as Env;
  });

  it("starts a new business with Pro only when an administrator asks for it", async () => {
    await create("new-cafe", "T3");
    await create("says-no", "T3", { pro: false });
    await create("asks-pro", "T2", { pro: true });
    expect(await plan("new-cafe")).toMatchObject({ tier: 3, planTier: "T3", pro: false });
    expect(await plan("says-no")).toMatchObject({ tier: 3, planTier: "T3", pro: false });
    expect(await plan("asks-pro")).toMatchObject({ tier: 2, planTier: "T2", pro: true });
  });

  it("starts a new business on tier 1 without Pro when no tier is sent", async () => {
    expect((await request("/admin/businesses", "POST", { businessId: "no-tier", name: "No tier" })).status).toBe(201);
    expect(await plan("no-tier")).toMatchObject({ tier: 1, planTier: "T1", pro: false });
  });

  it("lets a role that may not change plans start a business only on tier 1 without Pro, and creates nothing otherwise", async () => {
    for (const role of ["editor", "publisher"]) {
      await DB.prepare("INSERT INTO staff_identities (subject, role, active, created_at, updated_at) VALUES (?, ?, 1, ?, ?)").bind(`test-${role}`, role, now, now).run();
      const post = (businessId: string, extra: Record<string, unknown>) => app.request("/admin/businesses", { method: "POST",
        headers: { ...headers, "x-local-test-staff": `test-${role}` },
        body: JSON.stringify({ businessId, name: businessId, ...extra }) }, env);
      for (const asked of [{ imagePlanTier: "T2" }, { imagePlanTier: "T3" }, { imagePlanTier: "T1", pro: true }, { pro: true }]) {
        const refused = await post(`${role}-asks`, asked);
        expect(refused.status, `${role} ${JSON.stringify(asked)}`).toBe(403);
        expect(await refused.json()).toEqual({ error: "forbidden" });
        expect(await DB.prepare("SELECT id FROM businesses WHERE id = ?").bind(`${role}-asks`).first()).toBeNull();
      }
      for (const [id, asked] of [[`${role}-no-tier`, {}], [`${role}-tier-1`, { imagePlanTier: "T1", pro: false }]] as const) {
        expect((await post(id, asked)).status, id).toBe(201);
        expect(await plan(id)).toMatchObject({ tier: 1, planTier: "T1", pro: false });
      }
    }
  });

  it("lets every active administrator open and change the plan of a business an editor starts, and nobody else", async () => {
    const add = (subject: string, role: string, active: number) => DB.prepare(
      "INSERT INTO staff_identities (subject, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").bind(subject, role, active, now, now).run();
    await add("test-editor", "editor", 1); await add("other-editor", "editor", 1); await add("other-admin", "administrator", 1); await add("off-admin", "administrator", 0);
    const as = (subject: string, path: string, method = "GET", body?: unknown) => app.request(path, {
      method, headers: { ...headers, "x-local-test-staff": subject }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
    expect((await as("test-editor", "/admin/businesses", "POST", { businessId: "editor-cafe", name: "Editor cafe" })).status).toBe(201);
    const grants = async (id: string) => (await DB.prepare("SELECT subject FROM staff_business_grants WHERE business_id = ? ORDER BY subject").bind(id)
      .all<{ subject: string }>()).results.map(({ subject }) => subject);
    expect(await grants("editor-cafe")).toEqual(["other-admin", "test-admin", "test-editor"]);

    const overview = "/admin/businesses/editor-cafe/overview";
    for (const subject of ["test-editor", "test-admin", "other-admin"]) expect((await as(subject, overview)).status, subject).toBe(200);
    const { revision } = await plan("editor-cafe");
    const changed = await as("other-admin", planPath("editor-cafe"), "PUT", { tier: 2, pro: true, reason: "Plan sold", expectedRevision: revision });
    expect(changed.status, await changed.clone().text()).toBe(200);
    expect(await plan("editor-cafe")).toMatchObject({ tier: 2, pro: true });

    expect((await as("other-editor", overview)).status).toBe(403);
    expect((await as("test-editor", planPath("editor-cafe"), "PUT", { tier: 3, reason: "Not allowed", expectedRevision: revision + 1 })).status).toBe(403);
    expect([401, 403]).toContain((await as("off-admin", overview)).status);
    // An administrator added after the business is not given it: access is written once, when it is created.
    await add("late-admin", "administrator", 1);
    expect((await as("late-admin", overview)).status).toBe(403);
    // One an administrator starts goes to the other active administrators too, and the creator is written once.
    await create("admin-cafe", "T2");
    expect(await grants("admin-cafe")).toEqual(["late-admin", "other-admin", "test-admin"]);
  });

  it("answers all six plans as the owner's table has them", async () => {
    await create("six-plans", "T1");
    const limits = { 1: [35, 0, 0, 0], 2: [120, 60, 3, 20], 3: [null, 300, null, null] } as const;
    let revision = (await plan("six-plans")).revision;
    for (const tier of [1, 2, 3] as const) for (const pro of [false, true]) {
      const saved = await change("six-plans", { tier, pro, expectedRevision: revision });
      const [imageLimit, itemLimit, choiceLimit, answerLimit] = limits[tier];
      expect(saved, `tier ${tier}, Pro ${pro}`).toMatchObject({ tier, planTier: `T${tier}`, pro, revision: revision + 1, imageLimit, itemLimit, choiceLimit, answerLimit,
        featureTiers: { catalog: 2, cashierRing: 2, loyalty: 3, staffExtras: 3, regulars: 3, menuTimes: 3 },
        proFeatureTiers: { analyticsPack: 1, aiOnboarding: 1, fullSales: 2, guestAdvice: 3, telegramBot: 3, menuTimesEdit: 3 } });
      expect(saved.entitlements!.features).toEqual({ catalog: tier >= 2, cart: tier >= 2, offers: tier >= 2, groupOrders: tier >= 2, waiterScan: tier >= 2,
        cashierRing: tier >= 2, loyalty: tier === 3, staffExtras: tier === 3, regulars: tier === 3, menuTimes: tier === 3 });
      expect(saved.proFeatures).toEqual({ analyticsPack: pro, aiOnboarding: pro, fullSales: pro && tier >= 2, guestAdvice: pro && tier === 3, telegramBot: pro && tier === 3, menuTimesEdit: pro && tier === 3 });
      revision = saved.revision;
    }
  });

  it("refuses tier 4 and a stale revision, and writes nothing for either", async () => {
    const created = await request("/admin/businesses", "POST", { businessId: "tier-four", name: "Tier four", imagePlanTier: "T4" });
    expect(created.status).toBe(409);
    expect(await created.json()).toMatchObject({ error: "image_plan_unconfigured" });
    expect(await DB.prepare("SELECT id FROM businesses WHERE id = 'tier-four'").first()).toBeNull();
    await create("refusals", "T2");
    const { revision } = await plan("refusals");
    expect((await request(planPath("refusals"), "PUT", { tier: 4, reason: "Too high", expectedRevision: revision })).status).toBe(400);
    expect((await request(planPath("refusals"), "PUT", { tier: 3, pro: 1, reason: "Not a yes or no", expectedRevision: revision })).status).toBe(400);
    const stale = await request(planPath("refusals"), "PUT", { tier: 3, pro: true, reason: "Stale", expectedRevision: revision + 1 });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ error: "revision_conflict" });
    expect(await plan("refusals")).toMatchObject({ tier: 2, pro: false, revision });
    expect(await audits("refusals")).toEqual([]);
  });

  it("changes only Pro in one revision and one audit row, republishes the live page, and keeps Pro when it is not sent", async () => {
    await create("only-pro", "T2");
    expect((await request("/admin/businesses/only-pro/pages", "POST", { pageId: "only-pro-page", title: "Only Pro", slug: "only-pro", language: "en",
      templateId: "profile-default", initialProfile: profile })).status).toBe(201);
    const published = await request("/admin/businesses/only-pro/pages/only-pro-page/publish", "POST",
      { expectedDraftRevision: 1, operationId: "only-pro-1", idempotencyKey: "only-pro-1" });
    expect(published.status, await published.clone().text()).toBe(200);
    const { revision } = await plan("only-pro");
    const livePage = async () => {
      const row = await DB.prepare(`SELECT pp.html_key AS htmlKey FROM business_pages p JOIN page_publications pp ON pp.id = p.published_publication_id
        WHERE p.id = 'only-pro-page'`).first<{ htmlKey: string }>();
      return (await (await env.PUBLIC_OUTPUT.get(row!.htmlKey))!.text());
    };
    expect(await livePage()).not.toContain("data-analytics-action=");

    const on = await change("only-pro", { tier: 2, pro: true, expectedRevision: revision });
    expect(on).toMatchObject({ tier: 2, pro: true, revision: revision + 1, republished: [{ pageId: "only-pro-page", republished: true }] });
    expect(await audits("only-pro")).toEqual([{ tier: 2, pro: true, reason: "Plan change test", revision: revision + 1 }]);
    await requireBusinessProFeature(DB, "only-pro", "fullSales");
    expect(await livePage(), "the republished page counts presses").toContain("data-analytics-action=");

    const kept = await change("only-pro", { tier: 3, expectedRevision: revision + 1 });
    expect(kept).toMatchObject({ tier: 3, pro: true, revision: revision + 2 });
    expect((await audits("only-pro"))[1]).toEqual({ tier: 3, reason: "Plan change test", revision: revision + 2 });

    expect(await change("only-pro", { tier: 3, pro: false, expectedRevision: revision + 2 })).toMatchObject({ tier: 3, pro: false, revision: revision + 3 });
    await expect(requireBusinessProFeature(DB, "only-pro", "telegramBot")).rejects.toMatchObject({ code: "feature_not_entitled", details: { feature: "telegramBot", requiredTier: 3, requiredPro: true } });
    expect(await audits("only-pro")).toHaveLength(3);
  });
});
