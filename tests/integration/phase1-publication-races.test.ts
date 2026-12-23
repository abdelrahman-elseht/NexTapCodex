import { readFile, readdir } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app, { scheduled } from "../../workers/phase1-foundation/src/index";
import { SCHEDULE_CATALOG_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";

const staffHeaders = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const profile = {
  language: "en", direction: "ltr", brandName: "Race Studio", businessName: "Race Studio",
  logo: { src: "logo.svg", alt: "Race Studio" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Synthetic" }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Race Studio" },
};

describe("publication generation fences and scoped media identity", () => {
  let runtime: Miniflare | undefined;

  afterEach(async () => runtime?.dispose());

  it("keeps a cancelled scheduled snapshot inactive and publishes identical bytes on separate pages", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "publication-races" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await runtime.getD1Database("DB");
    await applyMigrations(DB);
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();

    const actualOutput = await runtime.getR2Bucket("PUBLIC_OUTPUT");
    let cancelWhenStaged = false;
    const output = new Proxy(actualOutput, {
      get(target, property) {
        if (property === "put") {
          return async (key: string, bytes: unknown, options?: unknown) => {
            if (cancelWhenStaged && key.startsWith("publications/race-business/race-page/v2/")) {
              cancelWhenStaged = false;
              const cancelled = await request("/admin/businesses/race-business/pages/race-page/schedules/race-notice/cancel", "POST", {
                expectedRevision: 1, expectedGeneration: 2, idempotencyKey: "cancel-during-publish",
              });
              expect(cancelled.status).toBe(200);
            }
            return target.put(key, bytes as never, options as never);
          };
        }
        const member = Reflect.get(target, property, target) as unknown;
        return typeof member === "function" ? member.bind(target) : member;
      },
    }) as unknown as Env["PUBLIC_OUTPUT"];
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false",
      DIAGNOSTICS_ENABLED: "false", DB, PUBLIC_OUTPUT: output,
      PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"), LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"),
      ASSETS: { fetch: async () => new Response("missing", { status: 404 }) },
    } as unknown as Env;
    async function request(path: string, method: string, body?: unknown): Promise<Response> {
      return app.request(path, {
        method, headers: staffHeaders, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }, env);
    }

    expect((await request("/admin/businesses", "POST", {
      businessId: "race-business", name: "Race business", imagePlanTier: "T2",
    })).status).toBe(201);
    expect((await request("/admin/businesses", "POST", {
      businessId: "second-business", name: "Second business", imagePlanTier: "T2",
    })).status).toBe(201);
    await createPage(request, "race-business", "race-page", "race-page");
    await createPage(request, "second-business", "second-page", "second-page");

    const bytes = Uint8Array.from(atob(opaqueAvif), (character) => character.charCodeAt(0));
    const secondSource = await upload("second-business", "second-page");
    const firstSource = await upload("race-business", "race-page");
    expect(firstSource.sha256).toBe(secondSource.sha256);
    expect(firstSource.id).not.toBe(secondSource.id);
    await setCover("race-business", "race-page", firstSource.id);
    await setCover("second-business", "second-page", secondSource.id);
    const firstPublication = await publish("race-business", "race-page", "publish-first");
    const secondPublication = await publish("second-business", "second-page", "publish-second");
    const firstMedia = await mediaFromManifest(firstPublication.manifestKey);
    const secondMedia = await mediaFromManifest(secondPublication.manifestKey);
    expect(firstMedia.id).not.toBe(secondMedia.id);
    expect(firstMedia.key).not.toBe(secondMedia.key);
    expect(firstMedia.sha256).toBe(secondMedia.sha256);
    expect(firstMedia.publicKey).not.toBe(secondMedia.publicKey);
    expect(await verifiedBytes(firstMedia.key)).toEqual(bytes);
    expect(await verifiedBytes(secondMedia.key)).toEqual(bytes);
    expect(await DB.prepare("SELECT COUNT(*) AS count FROM media_assets WHERE sha256 = ? AND media_role = 'derivative'")
      .bind(firstSource.sha256).first()).toEqual({ count: 2 });

    const noticeStart = new Date(Date.now() + 120_000).toISOString();
    const noticeEnd = new Date(Date.parse(noticeStart) + 60_000).toISOString();
    const saved = await request("/admin/businesses/race-business/pages/race-page/schedules/race-notice", "PUT", {
      kind: "announcement", expectedRevision: 0, expectedGeneration: 0, timezone: "UTC", allDay: false,
      startsAtUtc: noticeStart, endsAtUtc: noticeEnd, draft: { en: "Must remain hidden", ar: "مخفي" },
      idempotencyKey: "save-race-notice",
    });
    expect(saved.status).toBe(200);
    const schedule = await saved.json() as { revision: number; generation: number };
    const schedulePublish = await request("/admin/businesses/race-business/pages/race-page/schedules/race-notice/publish", "POST", {
      expectedRevision: schedule.revision, expectedGeneration: schedule.generation,
      operationId: "publish-race-notice", idempotencyKey: "publish-race-notice",
    });
    expect(schedulePublish.status).toBe(200);

    const liveBefore = await readLivePublication();
    const publicationCountBefore = await DB.prepare("SELECT COUNT(*) AS count FROM page_publications WHERE page_id = 'race-page'")
      .first<{ count: number }>();
    const starts = Date.parse(noticeStart);
    cancelWhenStaged = true;
    await runCron(env, starts);

    const liveAfter = await readLivePublication();
    expect(liveAfter).toEqual(liveBefore);
    expect(await DB.prepare("SELECT state, generation FROM page_schedules WHERE id = 'race-notice'")
      .first()).toEqual({ state: "cancelled", generation: 3 });
    expect(await DB.prepare(`SELECT state FROM page_schedule_work WHERE schedule_id = 'race-notice'
      AND transition = 'start'`).first()).toEqual({ state: "cancelled" });
    expect(await DB.prepare(`SELECT COUNT(*) AS count FROM page_publications WHERE page_id = 'race-page'
      AND id = ?`).bind(liveBefore?.published_publication_id).first()).toEqual({ count: 1 });
    expect(await DB.prepare("SELECT COUNT(*) AS count FROM page_publications WHERE page_id = 'race-page'")
      .first()).toEqual(publicationCountBefore);
    await publish("race-business", "race-page", "publish-after-cancel");
    expect(await DB.prepare(`SELECT publication_version, published_publication_id FROM business_pages
      WHERE id = 'race-page'`).first()).toMatchObject({ publication_version: 2 });
    expect(await DB.prepare("SELECT COUNT(*) AS count FROM page_publications WHERE page_id = 'race-page'")
      .first()).toEqual({ count: (publicationCountBefore?.count ?? 0) + 1 });

    async function upload(businessId: string, pageId: string): Promise<{ id: string; sha256: string }> {
      const response = await app.request(`/admin/businesses/${businessId}/pages/${pageId}/media`, {
        method: "PUT", headers: { ...staffHeaders, "content-type": "image/avif" }, body: bytes,
      }, env);
      expect(response.status).toBe(201);
      return await response.json() as { id: string; sha256: string };
    }

    async function setCover(businessId: string, pageId: string, mediaAssetId: string): Promise<void> {
      const response = await request(`/admin/businesses/${businessId}/pages/${pageId}/sections/profile-view`, "PUT", {
        expectedRevision: 1, content: { ...profile, cover: { ...profile.cover, mediaAssetId } },
      });
      expect(response.status).toBe(200);
    }

    async function publish(businessId: string, pageId: string, operationId: string): Promise<{ manifestKey: string }> {
      const response = await request(`/admin/businesses/${businessId}/pages/${pageId}/publish`, "POST", {
        expectedDraftRevision: 2, operationId, idempotencyKey: operationId,
      });
      expect(response.status).toBe(200);
      return await response.json() as { manifestKey: string };
    }

    async function mediaFromManifest(key: string): Promise<{ id: string; key: string; publicKey: string; sha256: string }> {
      const manifest = await actualOutput.get(key);
      expect(manifest).not.toBeNull();
      const value = await manifest!.json() as { media: Array<{ id: string; key: string; publicKey: string; sha256: string }> };
      return value.media[0]!;
    }

    async function verifiedBytes(key: string): Promise<Uint8Array> {
      const stored = await output.get(key);
      expect(stored).not.toBeNull();
      const storedBytes = new Uint8Array(await stored!.arrayBuffer());
      expect(await digest(storedBytes)).toBe(key.split("/").at(-1)?.replace(".avif", ""));
      return storedBytes;
    }

    async function readLivePublication(): Promise<{ published_publication_id: string; availability_state: string; html_key: string } | null> {
      return await DB.prepare(`SELECT p.published_publication_id, p.availability_state, pub.html_key
        FROM business_pages p JOIN page_publications pub ON pub.id = p.published_publication_id
        WHERE p.id = 'race-page'`).first();
    }
  });
});

async function createPage(
  request: (path: string, method: string, body?: unknown) => Promise<Response>,
  businessId: string, pageId: string, slug: string,
): Promise<void> {
  const response = await request(`/admin/businesses/${businessId}/pages`, "POST", {
    pageId, title: pageId, slug, language: "en", templateId: "profile-default", initialProfile: profile,
  });
  expect(response.status, await response.clone().text()).toBe(201);
}

async function applyMigrations(db: Env["DB"]): Promise<void> {
  const files = (await readdir("infra/cloudflare/d1/migrations")).filter((name) => name.endsWith(".sql")).sort();
  for (const file of files) {
    const source = (await readFile(`infra/cloudflare/d1/migrations/${file}`, "utf8")).replace(/^\s*--.*$/gm, "");
    for (const sql of source.split(";").map((statement) => statement.trim()).filter(Boolean)) {
      if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(sql)) await db.prepare(sql).run();
    }
  }
}

async function runCron(env: Env, scheduledTime: number): Promise<void> {
  const pending: Promise<unknown>[] = [];
  await scheduled({ scheduledTime, cron: SCHEDULE_CATALOG_CRON, noRetry() {} }, env, {
    waitUntil(promise: Promise<unknown>) { pending.push(promise); },
    passThroughOnException() {},
  } as never);
  await Promise.all(pending);
}

async function digest(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes).buffer as ArrayBuffer);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
