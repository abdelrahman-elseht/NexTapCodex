import { readFile, readdir } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app, { scheduled } from "../../workers/phase1-foundation/src/index";
import { SCHEDULE_CATALOG_CRON, WIFI_LEAD_EXPIRY_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";

const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const profile = {
  language: "en", direction: "ltr", brandName: "Schedule Studio", businessName: "Schedule Studio",
  logo: { src: "logo.svg", alt: "Schedule Studio" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Synthetic schedule test" }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Schedule Studio" },
};

interface PublicationManifest {
  publicationId: string;
  artifacts: Array<{ key: string; sha256: string; byteLength: number }>;
  catalog: { key: string; sha256: string; byteLength: number } | null;
  media: Array<{ id: string; key: string; sha256: string; byteLength: number }>;
}

describe("migrated scheduled publication lifecycle", () => {
  let runtime: Miniflare | undefined;

  afterEach(async () => runtime?.dispose());

  it("publishes and expires only current schedule generations, retaining verified snapshots across retry", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "scheduled-publication" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await runtime.getD1Database("DB");
    const migrationNames = (await readdir("infra/cloudflare/d1/migrations"))
      .filter((name) => name.endsWith(".sql")).sort();
    for (const name of migrationNames) {
      const source = (await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8"))
        .replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    const actualOutput = await runtime.getR2Bucket("PUBLIC_OUTPUT");
    let failNextScheduledWrite = false;
    let failCatalogReference = true;
    const output = new Proxy(actualOutput, {
      get(target, property) {
        if (property === "put") {
          return async (key: string, value: unknown, options?: unknown) => {
            if (failCatalogReference && key === "catalogs/schedule-page/current.json") {
              failCatalogReference = false;
              throw new Error("injected_catalog_reference_failure");
            }
            if (failNextScheduledWrite && key.startsWith("publications/schedule-business/schedule-page/v")) {
              failNextScheduledWrite = false;
              throw new Error("injected_r2_publish_failure");
            }
            return target.put(key, value as never, options as never);
          };
        }
        const value = Reflect.get(target, property, target) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as unknown as Env["PUBLIC_OUTPUT"];
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false",
      DIAGNOSTICS_ENABLED: "false", DB, PUBLIC_OUTPUT: output,
      PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"), LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"),
      ASSETS: { fetch: async () => new Response("missing", { status: 404 }) },
    } as unknown as Env;
    const idleProbe = spyScheduledDb(DB);
    await runCron({ ...env, DB: idleProbe.db }, Date.now());
    expect(idleProbe.queries).toHaveLength(1);
    const probeAt = new Date().toISOString();
    const plan = await DB.prepare(`EXPLAIN QUERY PLAN ${idleProbe.queries[0]}`)
      .bind(probeAt, probeAt, probeAt).all<{ detail: string }>();
    expect(plan.results.map(({ detail }) => detail).join("\n")).toContain("page_schedule_work_due_idx");
    const unknown = spyScheduledDb(DB);
    await runCron({ ...env, DB: unknown.db }, Date.now(), "unexpected");
    expect(unknown.queries).toHaveLength(0);
    const request = async (path: string, method: string, body?: unknown): Promise<Response> => app.request(path, {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, env);

    const createdBusiness = await request("/admin/businesses", "POST", {
      businessId: "schedule-business", name: "Schedule business", imagePlanTier: "T2",
    });
    expect(createdBusiness.status).toBe(201);
    const createdPage = await request("/admin/businesses/schedule-business/pages", "POST", {
      pageId: "schedule-page", title: "Schedule page", slug: "schedule-page", language: "en",
      templateId: "profile-default", initialProfile: profile,
    });
    expect(createdPage.status).toBe(201);

    const sourceBytes = Uint8Array.from(atob(opaqueAvif), (character) => character.charCodeAt(0));
    const upload = await app.request("/admin/businesses/schedule-business/pages/schedule-page/media", {
      method: "PUT", headers: { ...headers, "content-type": "image/avif" }, body: sourceBytes,
    }, env);
    expect(upload.status).toBe(201);
    const uploaded = await upload.json() as { id: string; sha256: string };
    const mediaProfile = { ...profile, cover: { ...profile.cover, mediaAssetId: uploaded.id } };
    const changedProfile = await request("/admin/businesses/schedule-business/pages/schedule-page/sections/profile-view", "PUT", {
      expectedRevision: 1, content: mediaProfile,
    });
    expect(changedProfile.status).toBe(200);

    const catalog = await request("/admin/businesses/schedule-business/pages/schedule-page/catalog", "PUT", {
      expectedRevision: 1, categories: [{ id: "drinks", title: { en: "Drinks", ar: "مشروبات" } }],
      products: [
        { id: "coffee", productCode: "coffee", title: { en: "Coffee", ar: "قهوة" }, options: [], priceMinor: 500, visible: true, priceVisible: true, categoryIds: ["drinks"] },
        { id: "tea", productCode: "tea", title: { en: "Tea", ar: "شاي" }, options: [], priceMinor: 400, visible: true, priceVisible: true, categoryIds: ["drinks"] },
      ],
    });
    expect(catalog.status, await catalog.clone().text()).toBe(200);
    const catalogPublished = await request("/admin/businesses/schedule-business/pages/schedule-page/catalog/publish", "POST", {
      expectedRevision: 2,
    });
    // The injected reference-write failure leaves the activation pending repair, which the route reports as 202.
    expect(catalogPublished.status).toBe(202);
    const repair =DB.prepare("SELECT page_id FROM catalog_reference_reconciliation WHERE page_id='schedule-page'");
    expect(await repair.first()).toEqual({ page_id: "schedule-page" });
    await runCron(env, Date.now());
    expect(await repair.first()).toBeNull();
    const initialPublicationResponse = await request("/admin/businesses/schedule-business/pages/schedule-page/publish", "POST", {
      expectedDraftRevision: 2, operationId: "schedule-baseline", idempotencyKey: "schedule-baseline",
    });
    expect(initialPublicationResponse.status).toBe(200);
    const initialPublication = await initialPublicationResponse.json() as { publicationId: string };
    const initialSnapshot = await readActiveSnapshot(DB, output);
    expect(initialSnapshot.publicationId).toBe(initialPublication.publicationId);
    expect(initialSnapshot.manifest.media).toContainEqual(expect.objectContaining({
      id: expect.stringContaining(uploaded.id), publicKey: expect.any(String), sha256: uploaded.sha256,
    }));
    expect(initialSnapshot.catalog?.products.map((product) => product.id)).toEqual(["coffee", "tea"]);

    const weekly = await saveAndPublishSchedule(request, {
      id: "weekly-hours", kind: "weekly_hours", draft: [{ weekday: 1, startMinute: 540, endMinute: 1020, allDay: false }],
    });
    expect(weekly.state).toBe("active");

    const startAt = new Date(Date.now() + 120_000).toISOString();
    const endAt = new Date(Date.now() + 240_000).toISOString();
    const announcement = await saveAndPublishSchedule(request, {
      id: "announcement", kind: "announcement", startsAtUtc: startAt, endsAtUtc: endAt,
      draft: { en: "Scheduled notice", ar: "تنويه مجدول" },
    });
    const offer = await saveAndPublishSchedule(request, {
      id: "offer", kind: "offer", startsAtUtc: startAt, endsAtUtc: endAt, draft: { productIds: ["tea"], discount: { type: "percent", value: 20 } },
    });
    const override = await saveAndPublishSchedule(request, {
      id: "override", kind: "availability_override", startsAtUtc: startAt, endsAtUtc: endAt,
      draft: { state: "closed" },
    });
    const publicationBeforeStart = (await readActiveSnapshot(DB, output)).publicationId;

    await DB.prepare(`INSERT INTO wifi_forms (id, page_id, updated_at)
      VALUES ('cron-form', 'schedule-page', ?)`).bind(startAt).run();
    await DB.prepare(`INSERT INTO wifi_leads (id, page_id, form_id, idempotency_key, values_json, created_at, expires_at)
      VALUES ('expired', 'schedule-page', 'cron-form', 'expired', '{}', ?, ?),
             ('retained', 'schedule-page', 'cron-form', 'retained', '{}', ?, ?)`)
      .bind(startAt, startAt, startAt, new Date(Date.parse(startAt) + 86_400_000).toISOString()).run();
    const expiredLead = DB.prepare("SELECT id FROM wifi_leads WHERE id = 'expired'");
    const hourly = spyScheduledDb(DB, true);
    const hourlyEnv = { ...env, DB: hourly.db };
    await runCron(hourlyEnv, Date.parse(startAt), WIFI_LEAD_EXPIRY_CRON);
    expect(await expiredLead.first()).toEqual({ id: "expired" });
    await runCron(env, Date.parse(startAt) - 1);
    expect((await readActiveSnapshot(DB, output)).publicationId).toBe(publicationBeforeStart);
    await runCron(env, Date.parse(startAt));
    expect(await expiredLead.first()).toEqual({ id: "expired" });
    const activeSnapshot = await readActiveSnapshot(DB, output);
    expect(activeSnapshot.publicationId).not.toBe(publicationBeforeStart);
    expect(activeSnapshot.html).toContain("Scheduled notice");
    expect(activeSnapshot.html).toContain("Closed");
    expect(activeSnapshot.html).toContain("Monday");
    // A live offer keeps the whole catalog visible and only annotates eligible products.
    expect(activeSnapshot.catalog?.products.map((product) => product.id)).toEqual(["coffee", "tea"]);
    expect(activeSnapshot.catalog?.products.find((product) => product.id === "tea")?.offer)
      .toMatchObject({ discount: { type: "percent", value: 20 }, endsAtUtc: endAt });
    expect(activeSnapshot.catalog?.products.find((product) => product.id === "coffee")?.offer).toBeUndefined();
    expect(activeSnapshot.manifest.media).toContainEqual(expect.objectContaining({ sha256: uploaded.sha256 }));
    await expectRetainedSnapshot(output, initialSnapshot);
    expect(await DB.prepare("SELECT published_publication_id FROM business_pages WHERE id = 'schedule-page'")
      .first()).toEqual({ published_publication_id: activeSnapshot.publicationId });
    expect(await DB.prepare("SELECT COUNT(*) AS count FROM page_publications WHERE page_id = 'schedule-page'")
      .first<{ count: number }>()).toEqual({ count: 5 });
    expect(announcement.generation).toBe(2);
    expect(offer.generation).toBe(2);
    expect(override.generation).toBe(2);
    expect(await DB.prepare("SELECT state FROM page_schedule_work WHERE schedule_id IN ('announcement','offer','override') AND transition = 'start' ORDER BY schedule_id")
      .all()).toMatchObject({ results: [{ state: "completed" }, { state: "completed" }, { state: "completed" }] });

    await runCron(env, Date.parse(endAt) - 1);
    const expiryQuery = "DELETE FROM wifi_leads WHERE expires_at <= ?";
    await runCron(hourlyEnv, Date.parse(startAt) + 3_600_000, WIFI_LEAD_EXPIRY_CRON);
    // The hourly run also deletes, oldest first in rounds until caught up (domain/prune-oldest.ts), the loyalty log older
    // than 14 days, order claims older than 2 days, reward claims older than 90 days and guest order-limit rows older than
    // 2 days. Nothing to delete here, so each table takes one round. (The 400-day totals go only in the 03 UTC run.)
    const prune = (table: string) => `DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} ORDER BY rowid LIMIT ?) AND created_at<?`;
    // Each of the two hourly runs adds the 400-day totals delete only if it falls in the 03 UTC hour.
    const hourlyCleanup = (at: number, archived: number) => [expiryQuery, prune("loyalty_events"), prune("loyalty_order_claims"),
      prune("loyalty_reward_claims"), ...(new Date(at).getUTCHours() === 3
        ? ["DELETE FROM loyalty_daily WHERE local_day<?", "DELETE FROM loyalty_flags WHERE local_day<?",
          "DELETE FROM loyalty_pin_tries WHERE last_at<?", "DELETE FROM loyalty_email_days WHERE day<?"] : []),
      prune("pager_order_guard"),
      // full orders past 45 days (domain/order-history-store.ts), in the 03 UTC run only
      ...(new Date(at).getUTCHours() === 3 ? ["DELETE FROM page_order_records WHERE day<?",
        "SELECT page_id AS pageId,day,items_json AS items FROM page_order_days WHERE day<? AND items_json IS NOT NULL LIMIT ?"] : []),
      // old menu versions move to R2 (domain/publication-archive.ts): the page's older two by the second run
      "SELECT a.id,a.business_id AS businessId FROM business_pages p JOIN page_publications a ON a.page_id=p.id WHERE a.version<=p.publication_version-? AND a.id IS NOT p.published_publication_id AND octet_length(a.snapshot_json)>? LIMIT ?",
      ...Array.from({ length: archived }, () => ["SELECT snapshot_json AS json FROM page_publications WHERE id=?",
        "UPDATE page_publications SET snapshot_json=? WHERE id=? AND NOT EXISTS (SELECT 1 FROM business_pages live WHERE live.published_publication_id=page_publications.id)"]).flat(),
      // the Telegram bot's housekeeping (bot/links.ts pruneTelegramState): old update ids, expired link codes, idle sessions
      "DELETE FROM telegram_updates WHERE received_at<?", "DELETE FROM telegram_link_codes WHERE expires_at<?",
      "DELETE FROM telegram_bot_sessions WHERE updated_at<?"];
    expect(hourly.queries).toEqual([...hourlyCleanup(Date.parse(startAt), 0), ...hourlyCleanup(Date.parse(startAt) + 3_600_000, 2)]);
    expect(await expiredLead.first()).toBeNull();
    expect(await DB.prepare("SELECT id FROM wifi_leads WHERE id = 'retained'").first()).toEqual({ id: "retained" });
    expect((await readActiveSnapshot(DB, output)).publicationId).toBe(activeSnapshot.publicationId);
    await runCron(env, Date.parse(endAt));
    const endedSnapshot = await readActiveSnapshot(DB, output);
    expect(endedSnapshot.publicationId).not.toBe(activeSnapshot.publicationId);
    expect(endedSnapshot.html).not.toContain("Scheduled notice");
    expect(endedSnapshot.html).toContain("Monday");
    expect(endedSnapshot.catalog?.products.map((product) => product.id)).toEqual(["coffee", "tea"]);
    await expectRetainedSnapshot(output, activeSnapshot);
    expect(await DB.prepare("SELECT state FROM page_schedules WHERE id IN ('announcement','offer','override') ORDER BY id")
      .all()).toMatchObject({ results: [{ state: "completed" }, { state: "completed" }, { state: "completed" }] });

    const cancelledAt = new Date(Date.now() + 360_000).toISOString();
    const cancelled = await saveAndPublishSchedule(request, {
      id: "cancelled-notice", kind: "announcement", startsAtUtc: cancelledAt,
      endsAtUtc: new Date(Date.parse(cancelledAt) + 60_000).toISOString(), draft: { en: "Must stay hidden", ar: "يجب أن يبقى مخفيًا" },
    });
    const cancelResponse = await request("/admin/businesses/schedule-business/pages/schedule-page/schedules/cancelled-notice/cancel", "POST", {
      expectedRevision: cancelled.revision, expectedGeneration: cancelled.generation, idempotencyKey: "cancel-schedule",
    });
    expect(cancelResponse.status).toBe(200);
    const beforeCancelledDue = (await readActiveSnapshot(DB, output)).publicationId;
    await runCron(env, Date.parse(cancelledAt));
    expect((await readActiveSnapshot(DB, output)).publicationId).toBe(beforeCancelledDue);
    expect(await DB.prepare("SELECT state FROM page_schedule_work WHERE schedule_id = 'cancelled-notice'")
      .first()).toEqual({ state: "cancelled" });

    const staleAt = new Date(Date.now() + 480_000).toISOString();
    const stale = await saveAndPublishSchedule(request, {
      id: "stale-notice", kind: "announcement", startsAtUtc: staleAt,
      endsAtUtc: new Date(Date.parse(staleAt) + 60_000).toISOString(), draft: { en: "Stale generation", ar: "جيل قديم" },
    });
    await DB.prepare("UPDATE page_schedules SET generation = generation + 1 WHERE id = 'stale-notice'").run();
    const beforeStaleDue = (await readActiveSnapshot(DB, output)).publicationId;
    await runCron(env, Date.parse(staleAt));
    expect((await readActiveSnapshot(DB, output)).publicationId).toBe(beforeStaleDue);
    expect(await DB.prepare("SELECT state, generation FROM page_schedule_work WHERE schedule_id = 'stale-notice' AND transition = 'start'")
      .first()).toEqual({ state: "pending", generation: stale.generation });

    const failureAt = new Date(Date.now() + 540_000).toISOString();
    await saveAndPublishSchedule(request, {
      id: "retry-notice", kind: "announcement", startsAtUtc: failureAt,
      endsAtUtc: new Date(Date.parse(failureAt) + 60_000).toISOString(), draft: { en: "Retry succeeds", ar: "إعادة المحاولة" },
    });
    const beforeFailure = await readActiveSnapshot(DB, output);
    failNextScheduledWrite = true;
    await runCron(env, Date.parse(failureAt));
    expect((await readActiveSnapshot(DB, output)).publicationId).toBe(beforeFailure.publicationId);
    expect(await DB.prepare("SELECT state, attempts FROM page_schedule_work WHERE schedule_id = 'retry-notice' AND transition = 'start'")
      .first()).toEqual({ state: "failed", attempts: 1 });
    await runCron(env, Date.parse(failureAt));
    const retried = await readActiveSnapshot(DB, output);
    expect(retried.publicationId).not.toBe(beforeFailure.publicationId);
    expect(retried.html).toContain("Retry succeeds");
    expect(await DB.prepare("SELECT state, attempts FROM page_schedule_work WHERE schedule_id = 'retry-notice' AND transition = 'start'")
      .first()).toEqual({ state: "completed", attempts: 2 });
    await expectRetainedSnapshot(output, beforeFailure);
  });
});

async function saveAndPublishSchedule(
  request: (path: string, method: string, body?: unknown) => Promise<Response>,
  input: { id: string; kind: string; draft: unknown; startsAtUtc?: string; endsAtUtc?: string },
): Promise<{ revision: number; generation: number; state: string }> {
  const root = "/admin/businesses/schedule-business/pages/schedule-page/schedules";
  const saved = await request(`${root}/${input.id}`, "PUT", {
    kind: input.kind, expectedRevision: 0, expectedGeneration: 0, timezone: "UTC", allDay: false,
    ...(input.startsAtUtc ? { startsAtUtc: input.startsAtUtc } : {}),
    ...(input.endsAtUtc ? { endsAtUtc: input.endsAtUtc } : {}),
    draft: input.draft, idempotencyKey: `save-${input.id}`,
  });
  expect(saved.status).toBe(200);
  const schedule = await saved.json() as { revision: number; generation: number; state: string };
  const published = await request(`${root}/${input.id}/publish`, "POST", {
    expectedRevision: schedule.revision, expectedGeneration: schedule.generation,
    operationId: `publish-${input.id}`, idempotencyKey: `publish-${input.id}`,
  });
  expect(published.status, await published.clone().text()).toBe(200);
  const publicationResponse = await published.json() as {
    revision?: number; generation?: number; state?: string;
    schedule?: { revision: number; generation: number; state: string };
  };
  return publicationResponse.schedule ?? publicationResponse as { revision: number; generation: number; state: string };
}

async function runCron(env: Env, scheduledTime: number, cron = SCHEDULE_CATALOG_CRON): Promise<void> {
  const promises: Promise<unknown>[] = [];
  await scheduled({ scheduledTime, cron, noRetry() {} }, env, {
    waitUntil(promise: Promise<unknown>) { promises.push(promise); },
    passThroughOnException() {},
  } as never);
  await Promise.all(promises);
}

function spyScheduledDb(db: Env["DB"], failExpiry = false): { db: Env["DB"]; queries: string[] } {
  const queries: string[] = [];
  const wrapped = new Proxy(db, { get(target, property) {
    if (property === "prepare") return (sql: string) => {
      queries.push(sql.replace(/\s+/g, " ").trim());
      if (failExpiry && sql.startsWith("DELETE FROM wifi_leads")) {
        failExpiry = false;
        throw new Error("injected_wifi_expiry_failure");
      }
      return target.prepare(sql);
    };
    const value = Reflect.get(target, property, target) as unknown;
    return typeof value === "function" ? value.bind(target) : value;
  } }) as Env["DB"];
  return { db: wrapped, queries };
}

async function readActiveSnapshot(db: Env["DB"], bucket: Env["PUBLIC_OUTPUT"]) {
  const page = await db.prepare(`SELECT p.published_publication_id AS publicationId, pub.manifest_key AS manifestKey,
      pub.manifest_sha256 AS manifestSha256, pub.manifest_bytes AS manifestBytes
    FROM business_pages p JOIN page_publications pub ON pub.id = p.published_publication_id WHERE p.id = 'schedule-page'`)
    .first<{ publicationId: string; manifestKey: string; manifestSha256: string; manifestBytes: number }>();
  expect(page).not.toBeNull();
  const manifestObject = await bucket.get(page!.manifestKey);
  expect(manifestObject).not.toBeNull();
  const manifestBytes = new Uint8Array(await manifestObject!.arrayBuffer());
  expect(manifestBytes.byteLength).toBe(page!.manifestBytes);
  expect(await sha256(manifestBytes)).toBe(page!.manifestSha256);
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as PublicationManifest;
  expect(manifest.publicationId).toBe(page!.publicationId);
  const artifact = manifest.artifacts[0]!;
  const htmlObject = await bucket.get(artifact.key);
  expect(htmlObject).not.toBeNull();
  const htmlBytes = new Uint8Array(await htmlObject!.arrayBuffer());
  expect(htmlBytes.byteLength).toBe(artifact.byteLength);
  expect(await sha256(htmlBytes)).toBe(artifact.sha256);
  const catalog = manifest.catalog
    ? await readVerifiedJson(bucket, manifest.catalog.key, manifest.catalog.sha256, manifest.catalog.byteLength)
    : null;
  for (const media of manifest.media) {
    await readVerifiedBytes(bucket, media.key, media.sha256, media.byteLength);
  }
  return {
    publicationId: page!.publicationId,
    manifestKey: page!.manifestKey,
    manifestSha256: page!.manifestSha256,
    manifest,
    html: new TextDecoder().decode(htmlBytes),
    catalog: catalog as { products: Array<{ id: string; offer?: Record<string, unknown> }> } | null,
  };
}

async function readVerifiedJson(bucket: Env["PUBLIC_OUTPUT"], key: string, expectedHash: string, expectedBytes: number): Promise<unknown> {
  const bytes = await readVerifiedBytes(bucket, key, expectedHash, expectedBytes);
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

async function readVerifiedBytes(bucket: Env["PUBLIC_OUTPUT"], key: string, expectedHash: string, expectedBytes: number): Promise<Uint8Array> {
  const object = await bucket.get(key);
  expect(object).not.toBeNull();
  const bytes = new Uint8Array(await object!.arrayBuffer());
  expect(bytes.byteLength).toBe(expectedBytes);
  expect(await sha256(bytes)).toBe(expectedHash);
  return bytes;
}

async function expectRetainedSnapshot(bucket: Env["PUBLIC_OUTPUT"], snapshot: Awaited<ReturnType<typeof readActiveSnapshot>>): Promise<void> {
  const manifestObject = await bucket.get(snapshot.manifestKey);
  expect(manifestObject).not.toBeNull();
  const manifestBytes = new Uint8Array(await manifestObject!.arrayBuffer());
  expect(await sha256(manifestBytes)).toBe(snapshot.manifestSha256);
  const artifact = await bucket.get(snapshot.manifest.artifacts[0]!.key);
  expect(artifact).not.toBeNull();
  const bytes = new Uint8Array(await artifact!.arrayBuffer());
  expect(await sha256(bytes)).toBe(snapshot.manifest.artifacts[0]!.sha256);
  if (snapshot.manifest.catalog) {
    await readVerifiedJson(bucket, snapshot.manifest.catalog.key, snapshot.manifest.catalog.sha256,
      snapshot.manifest.catalog.byteLength);
  }
  for (const media of snapshot.manifest.media) {
    await readVerifiedBytes(bucket, media.key, media.sha256, media.byteLength);
  }
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes).buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
