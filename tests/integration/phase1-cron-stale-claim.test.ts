import { readFile, readdir } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app, { scheduled } from "../../workers/phase1-foundation/src/index";
import { SCHEDULE_CATALOG_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import type { Env } from "../../workers/phase1-foundation/src/env";

// A cron run can die after it claimed a scheduled start (CPU limit, deploy). The claim time lets a later run take the row
// again once the claim is 15 minutes old, and the publish's own D1 conditions keep the page from being published twice
// when the first run was only slow and comes back.

const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const publicFolder = new URL("../../workers/phase1-foundation/public", import.meta.url);
const profile = {
  language: "en", direction: "ltr", brandName: "Stale", businessName: "Stale",
  logo: { src: "logo.svg", alt: "Stale" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Stale" }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Stale" },
};

describe("scheduled work left claimed by a run that died", () => {
  let runtime: Miniflare | undefined;
  afterEach(async () => { await runtime?.dispose(); });

  it("is taken again after 15 minutes and published once, even when the first run comes back", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "stale-claim" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await runtime.getD1Database("DB");
    for (const name of (await readdir("infra/cloudflare/d1/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
      const source = await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8");
      for (const sql of source.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(sql)) await DB.prepare(sql).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    const rawOutput = await runtime.getR2Bucket("PUBLIC_OUTPUT");
    // The first scheduled publish stops at its page write until the test lets it go on (a run that is slow or dead).
    let gate: { release: () => void; reached: Promise<void>; reach: () => void } | null = null;
    const output = new Proxy(rawOutput, { get(target, key) {
      const value = Reflect.get(target, key, target) as unknown;
      if (key === "put") return async (objectKey: string, ...rest: unknown[]) => {
        if (gate && objectKey.startsWith("publications/stale-business/stale-page/v") && objectKey.endsWith(".html")) {
          const held = gate;
          gate = null;
          held.reach();
          await new Promise<void>((resolve) => { held.release = resolve; });
        }
        return (value as (...a: unknown[]) => unknown).call(target, objectKey, ...rest);
      };
      return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    } }) as unknown as Env["PUBLIC_OUTPUT"];
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      DB, PUBLIC_OUTPUT: output, PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"),
      ASSETS: { fetch: async (input: string) => {
        try { return new Response(await readFile(new URL(`.${new URL(input).pathname}`, `${publicFolder.href}/`))); }
        catch { return new Response("missing", { status: 404 }); }
      } },
    } as unknown as Env;
    const request = (path: string, method = "GET", body?: unknown) => app.request(path, {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, env);
    const base = "/admin/businesses/stale-business/pages/stale-page";
    expect((await request("/admin/businesses", "POST", { businessId: "stale-business", name: "Stale", imagePlanTier: "T2" })).status).toBe(201);
    expect((await request("/admin/businesses/stale-business/pages", "POST", {
      pageId: "stale-page", title: "Stale", slug: "stale-page", language: "en", templateId: "profile-default", initialProfile: profile,
    })).status).toBe(201);
    expect((await request(`${base}/publish`, "POST", { expectedDraftRevision: 1, operationId: "base", idempotencyKey: "base" })).status).toBe(200);
    const schedule = async (id: string, startsAtUtc: string, text: string) => {
      const saved = await request(`${base}/schedules/${id}`, "PUT", {
        kind: "announcement", expectedRevision: 0, expectedGeneration: 0, timezone: "UTC", allDay: false, startsAtUtc,
        endsAtUtc: new Date(Date.parse(startsAtUtc) + 86_400_000).toISOString(), draft: { en: text, ar: "تنويه" }, idempotencyKey: `save-${id}`,
      });
      expect(saved.status).toBe(200);
      const body = await saved.json() as { revision: number; generation: number };
      expect((await request(`${base}/schedules/${id}/publish`, "POST", {
        expectedRevision: body.revision, expectedGeneration: body.generation, operationId: `pub-${id}`, idempotencyKey: `pub-${id}`,
      })).status).toBe(200);
    };
    const runCron = async (at: number) => {
      const promises: Promise<unknown>[] = [];
      await scheduled({ scheduledTime: at, cron: SCHEDULE_CATALOG_CRON, noRetry() {} }, env, {
        waitUntil(promise: Promise<unknown>) { promises.push(promise); }, passThroughOnException() {},
      } as never);
      return Promise.all(promises);
    };
    const work = (id: string) => DB.prepare("SELECT state, attempts, claimed_at FROM page_schedule_work WHERE schedule_id = ? AND transition = 'start'")
      .bind(id).first<{ state: string; attempts: number; claimed_at: string | null }>();
    const publications = async () => (await DB.prepare("SELECT COUNT(*) AS n FROM page_publications WHERE page_id = 'stale-page'").first<{ n: number }>())!.n;
    const live = async () => (await (await rawOutput.get("b/stale-page"))!.text());

    const startAt = Date.now() + 120_000;
    await schedule("slow-notice", new Date(startAt).toISOString(), "Slow notice");
    const before = await publications();
    let reach!: () => void;
    const reached = new Promise<void>((resolve) => { reach = resolve; });
    gate = { release: () => {}, reached, reach };
    const held = gate;
    const first = runCron(startAt);
    await reached;
    expect(await work("slow-notice")).toMatchObject({ state: "claimed", attempts: 1, claimed_at: new Date(startAt).toISOString() });

    // Five minutes later the claim is still fresh: the next run leaves the row alone.
    await runCron(startAt + 300_000);
    expect(await work("slow-notice")).toMatchObject({ state: "claimed", attempts: 1 });
    expect(await publications()).toBe(before);

    // Sixteen minutes later the claim counts as dead: this run takes the row and publishes it.
    await runCron(startAt + 960_000);
    expect(await work("slow-notice")).toMatchObject({ state: "completed", attempts: 2 });
    expect(await publications()).toBe(before + 1);
    expect(await live()).toContain("Slow notice");
    const pointer = await DB.prepare("SELECT published_publication_id AS id FROM business_pages WHERE id = 'stale-page'").first<{ id: string }>();

    // The first run comes back and finishes: it neither publishes again nor marks the completed work failed.
    held.release();
    await first;
    expect(await publications()).toBe(before + 1);
    expect(await work("slow-notice")).toMatchObject({ state: "completed", attempts: 2 });
    expect(await DB.prepare("SELECT published_publication_id AS id FROM business_pages WHERE id = 'stale-page'").first()).toEqual(pointer);

    // A row claimed before the claim time existed (NULL) is taken by the next run.
    const laterAt = startAt + 1_800_000;
    await schedule("old-claim", new Date(laterAt).toISOString(), "Old claim");
    await DB.prepare("UPDATE page_schedule_work SET state = 'claimed', attempts = 1, claimed_at = NULL WHERE schedule_id = 'old-claim' AND transition = 'start'").run();
    await runCron(laterAt);
    expect(await work("old-claim")).toMatchObject({ state: "completed", attempts: 2 });
    expect(await publications()).toBe(before + 2);
    expect(await live()).toContain("Old claim");
  }, 120_000);
});
