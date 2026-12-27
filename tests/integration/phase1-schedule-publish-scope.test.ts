// A publish the owner did not ask for (a planned start or end, a schedule published to run now, sold out, a cancel, a tier
// change) carries only what guests already see plus the one change, and never puts a page online for the first time.
import { readFile, readdir } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app, { scheduled } from "../../workers/phase1-foundation/src/index";
import { readOwnerHome } from "../../workers/phase1-foundation/src/domain/owner-home";
import { getOwnerDraftPage } from "../../workers/phase1-foundation/src/domain/owner-pages";
import { SCHEDULE_CATALOG_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import type { Env } from "../../workers/phase1-foundation/src/env";

const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1",
  "x-owner-schedule-page-publish-module-revision": "1" };
const profile = {
  language: "en", direction: "ltr", brandName: "Scope Cafe", businessName: "Scope Cafe",
  logo: { src: "logo.svg", alt: "Scope Cafe" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Synthetic scope test" }, gallery: [], socialLinks: [],
  openingHours: [{ day: "Monday", hours: "10:30–20:30" }],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Scope Cafe" },
};
const weeklyDraft = [{ weekday: 1, startMinute: 420, endMinute: 1080, allDay: false }];
const root = "/admin/businesses/sb/pages/sp";
const ownerRoot = "/owner/businesses/sb/pages/sp";

interface Saved { revision: number; generation: number; state: string }

describe("what a publish carries", () => {
  let runtime: Miniflare;
  let env: Env;
  let DB: Env["DB"];
  /** Runs once inside the next R2 write of a publication, then clears itself. */
  let onPublicationWrite: (() => Promise<void>) | null;

  beforeEach(async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "schedule-publish-scope" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    DB = await runtime.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir("infra/cloudflare/d1/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')").run();
    onPublicationWrite = null;
    const bucket = await runtime.getR2Bucket("PUBLIC_OUTPUT");
    const output = new Proxy(bucket, { get(target, property) {
      if (property === "put") return async (key: string, value: unknown, options?: unknown) => {
        const hook = key.startsWith("publications/") ? onPublicationWrite : null;
        if (hook) { onPublicationWrite = null; await hook(); }
        return target.put(key, value as never, options as never);
      };
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    } });
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: output as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("missing", { status: 404 }) } as unknown as Env["ASSETS"],
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience" };
    await ok(call("/admin/businesses", "POST", { businessId: "sb", name: "Scope business", imagePlanTier: "T2" }), 201);
    await ok(call("/admin/businesses/sb/pages", "POST", { pageId: "sp", title: "Scope", slug: "scope", language: "en",
      templateId: "profile-default", initialProfile: profile }), 201);
    await ok(call(`${root}/catalog`, "PUT", { expectedRevision: 1, products: ["tea", "coffee", "cake"].map((id) => ({
      id, productCode: id, title: { en: id, ar: id }, options: [], priceMinor: 500, visible: true, priceVisible: true })) }));
    await ok(call(`${root}/catalog/publish`, "POST", { expectedRevision: 2 }));
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','sb','owner',3,'now','now')`),
    ]);
  });

  afterEach(async () => runtime?.dispose());

  const call = (path: string, method: string, body?: unknown, headers: Record<string, string> = staff) =>
    app.request(path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);

  async function ok<T = unknown>(pending: Response | Promise<Response>, status = 200): Promise<T> {
    const response = await pending;
    expect(response.status, await response.clone().text()).toBe(status);
    return await response.json() as T;
  }

  const soon = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();

  /** Saves a schedule and publishes it, the way the Offers window and the Schedules screen do. */
  async function plan(id: string, kind: string, draft: unknown, times: { startsAtUtc?: string; endsAtUtc?: string } = {}, previous?: Saved) {
    const saved = await ok<Saved>(call(`${root}/schedules/${id}`, "PUT", { kind, expectedRevision: previous?.revision ?? 0,
      expectedGeneration: previous?.generation ?? 0, timezone: "UTC", allDay: false, draft,
      idempotencyKey: `save-${id}-${previous?.revision ?? 0}`, ...times }));
    const key = `publish-${id}-${saved.revision}`;
    const published = await ok<Saved & { schedule?: Saved; publication?: { publicationId: string } | null }>(
      call(`${root}/schedules/${id}/publish`, "POST", { expectedRevision: saved.revision, expectedGeneration: saved.generation,
        operationId: key, idempotencyKey: key }));
    return published.schedule ? { ...published.schedule, publication: published.publication } : published;
  }
  const offer = (productId: string, percent: number) => ({ productIds: [productId], discount: { type: "percent", value: percent } });
  const notice = (text: string) => ({ message: { en: text, ar: "" } });

  /** Saves a schedule the way the owner app does and returns what its Publish sends. `inEditor`: an offer saved in the
   *  page editor (the Offers window, a product's offer), which waits for the page's next Publish. */
  async function ownerDraft(id: string, kind: string, draft: unknown, times: { startsAtUtc?: string; endsAtUtc?: string } = {},
    { previous, inEditor = false }: { previous?: Saved; inEditor?: boolean } = {}) {
    const saved = await ok<Saved>(call(`${ownerRoot}/schedules/${id}`, "PUT", { kind, expectedRevision: previous?.revision ?? 0,
      expectedGeneration: previous?.generation ?? 0, timezone: "UTC", allDay: false, draft,
      idempotencyKey: `save-${id}-${previous?.revision ?? 0}`, ...times }, owner));
    const key = `publish-${id}-${saved.revision}`;
    return () => call(`${ownerRoot}/schedules/${id}/publish`, "POST", { expectedRevision: saved.revision,
      expectedGeneration: saved.generation, operationId: key, idempotencyKey: key, ...(inEditor ? { withPagePublish: true } : {}) }, owner);
  }
  const ownerPlan = async (...args: Parameters<typeof ownerDraft>) =>
    ok<Saved & { pagePublished: boolean }>((await ownerDraft(...args))());
  const listed = async () => Object.fromEntries((await ok<{ schedules: Array<{ id: string; onPage: boolean }> }>(
    call(`${ownerRoot}/schedules`, "GET", undefined, owner))).schedules.map((item) => [item.id, item.onPage]));
  const inEditor = (id: string, productId: string, percent: number, endsAtUtc = soon(7200), previous?: Saved) =>
    ownerPlan(id, "offer", offer(productId, percent), { startsAtUtc: soon(-60), endsAtUtc }, { ...(previous ? { previous } : {}), inEditor: true });

  async function publishPage(id: string) {
    const page = await DB.prepare("SELECT draft_revision AS revision FROM business_pages WHERE id='sp'").first<{ revision: number }>();
    return call(`${root}/publish`, "POST", { expectedDraftRevision: page!.revision, operationId: id, idempotencyKey: id });
  }

  async function cron(at: string) {
    const promises: Promise<unknown>[] = [];
    await scheduled({ scheduledTime: Date.parse(at), cron: SCHEDULE_CATALOG_CRON, noRetry() {} }, env,
      { waitUntil(promise: Promise<unknown>) { promises.push(promise); }, passThroughOnException() {} } as never);
    await Promise.all(promises);
  }

  const publicationCount = async () => (await DB.prepare("SELECT COUNT(*) AS n FROM page_publications WHERE page_id='sp'").first<{ n: number }>())!.n;
  const pointer = async () => (await DB.prepare("SELECT published_publication_id AS id FROM business_pages WHERE id='sp'").first<{ id: string | null }>())!.id;
  /** Transitions left behind: claimed or failed ones, and starts still waiting (a later end waiting is expected). */
  const openWork = async () => (await DB.prepare(`SELECT COUNT(*) AS n FROM page_schedule_work
    WHERE state IN ('claimed','failed') OR (state = 'pending' AND transition = 'start')`).first<{ n: number }>())!.n;
  const stateOf = async (id: string) => (await DB.prepare("SELECT state FROM page_schedules WHERE id=?").bind(id).first<{ state: string }>())!.state;

  /** What guests get now: each offered product's percentage, and the page HTML. */
  async function live() {
    const row = await DB.prepare(`SELECT pp.html_key AS htmlKey, pp.snapshot_json AS snapshot FROM business_pages p
      JOIN page_publications pp ON pp.id = p.published_publication_id WHERE p.id='sp'`).first<{ htmlKey: string; snapshot: string }>();
    const { profile: shown, catalog } = JSON.parse(row!.snapshot) as { profile: Record<string, unknown>;
      catalog: { products: Array<{ id: string; offer?: { discount: { value: number } } }> } };
    const products = catalog.products;
    return {
      profile: shown,
      offers: Object.fromEntries(products.flatMap((product) => product.offer ? [[product.id, product.offer.discount.value]] : [])),
      html: await (await env.PUBLIC_OUTPUT.get(row!.htmlKey))!.text(),
    };
  }

  describe("an offer saved in the page editor and not published yet", () => {
    // What turns Publish on in "Your page" and the line on Home (domain/page-behind.ts).
    const behind = async () => [
      (await getOwnerDraftPage(env.DB, { businessId: "sb", pageId: "sp" })).unpublishedChanges,
      (await readOwnerHome(env.DB, { history: async () => [] },
        { businessId: "sb", pageId: "sp", identityId: "none", demoOwner: true, now: new Date() })).unpublished,
    ];

    it("reads as waiting, also on a later visit, until a publish the owner asked for", async () => {
      await ok(publishPage("first"));
      expect(await behind()).toEqual([false, false]);

      const saved = await inEditor("a", "tea", 20);
      expect((await live()).offers).toEqual({});
      expect(await behind()).toEqual([true, true]);
      // A publish the owner did not ask for leaves it waiting.
      await plan("n", "announcement", notice("Fresh bread"), { startsAtUtc: soon(-60), endsAtUtc: soon(3600) });
      expect((await live()).offers).toEqual({});
      expect(await behind()).toEqual([true, true]);

      await ok(publishPage("second"));
      expect((await live()).offers).toEqual({ tea: 20 });
      expect(await behind()).toEqual([false, false]);

      // A change to the offer waits too.
      await inEditor("a", "tea", 30, soon(7200), saved);
      expect((await live()).offers).toEqual({ tea: 20 });
      expect(await behind()).toEqual([true, true]);
      await ok(publishPage("third"));
      expect(await behind()).toEqual([false, false]);
    });

    it("waits for nothing once it has ended", async () => {
      await ok(publishPage("first"));
      await inEditor("a", "tea", 20);
      await DB.prepare("UPDATE page_schedules SET ends_at_utc=? WHERE id='a'").bind(soon(-30)).run();
      expect(await behind()).toEqual([false, false]);
    });
  });

  describe("a page the owner never published", () => {
    it.each([
      { name: "a planned offer's start", run: async () => {
        const startsAtUtc = soon(120);
        await plan("a", "offer", offer("tea", 20), { startsAtUtc, endsAtUtc: soon(3600) });
        await cron(startsAtUtc);
      }, state: "active", offers: { tea: 20 }, hours: "10:30–20:30" },
      { name: "an offer's end", run: async () => {
        const startsAtUtc = soon(120);
        const endsAtUtc = soon(240);
        await plan("a", "offer", offer("tea", 20), { startsAtUtc, endsAtUtc });
        await cron(startsAtUtc);
        await cron(endsAtUtc);
      }, state: "completed", offers: {}, hours: "10:30–20:30" },
      { name: "a start and an end due in one run", run: async () => {
        const endsAtUtc = soon(240);
        await plan("a", "offer", offer("tea", 20), { startsAtUtc: soon(120), endsAtUtc });
        await cron(endsAtUtc);
      }, state: "completed", offers: {}, hours: "10:30–20:30" },
      // The end is claimed first (fewer attempts) and the start must not stay due for ever.
      { name: "an end that overtakes a start that had failed", run: async () => {
        const endsAtUtc = soon(240);
        await plan("a", "offer", offer("tea", 20), { startsAtUtc: soon(120), endsAtUtc });
        await DB.prepare("UPDATE page_schedule_work SET state = 'failed', attempts = 1 WHERE transition = 'start'").run();
        await cron(endsAtUtc);
      }, state: "completed", offers: {}, hours: "10:30–20:30" },
      { name: "cancelling a running offer", run: async () => {
        const running = await plan("a", "offer", offer("tea", 20), { startsAtUtc: soon(-60), endsAtUtc: soon(3600) });
        const cancelled = await ok<{ publication: unknown }>(call(`${root}/schedules/a/cancel`, "POST",
          { expectedRevision: running.revision, expectedGeneration: running.generation, idempotencyKey: "cancel-a" }));
        expect(cancelled.publication).toBeNull();
      }, state: "cancelled", offers: {}, hours: "10:30–20:30" },
      { name: "saving weekly hours", run: async () => {
        expect((await plan("a", "weekly_hours", weeklyDraft)).publication).toBeNull();
      }, state: "active", offers: {}, hours: "07:00–18:00" },
    ])("stays offline after $name, and the owner's first publish has what is running", async ({ run, state, offers, hours }) => {
      await run();
      expect(await pointer()).toBeNull();
      expect(await publicationCount()).toBe(0);
      expect((await env.PUBLIC_OUTPUT.list({ prefix: "publications/" })).objects).toEqual([]);
      expect(await stateOf("a")).toBe(state);
      expect(await openWork()).toBe(0);

      await ok(publishPage("first"));
      const page = await live();
      expect(page.offers).toEqual(offers);
      expect(page.html).toContain(hours);
    });

    it("answers weekly hours from the owner app as saved and not published, also on a replay", async () => {
      const saved = await ok<Saved>(call(`${ownerRoot}/schedules/w`, "PUT", { kind: "weekly_hours", expectedRevision: 0, expectedGeneration: 0,
        timezone: "UTC", allDay: false, draft: weeklyDraft, idempotencyKey: "owner-save" }, owner));
      const publish = () => ok<{ schedule: Saved; publication: unknown }>(call(`${ownerRoot}/schedules/w/publish`, "POST",
        { expectedRevision: saved.revision, expectedGeneration: saved.generation, operationId: "owner-weekly", idempotencyKey: "owner-weekly" }, owner));
      for (const answer of [await publish(), await publish()]) {
        expect(answer.schedule.state).toBe("active");
        expect(answer.publication).toBeNull();
      }
      expect(await publicationCount()).toBe(0);
    });

    it("keeps one published to start now for the first Publish, and says the page is not online", async () => {
      const answer = await ownerPlan("n", "announcement", notice("We open today"), { startsAtUtc: soon(-60), endsAtUtc: soon(3600) });
      expect(answer).toMatchObject({ state: "active", pagePublished: false });
      expect(await publicationCount()).toBe(0);
      expect(await listed()).toEqual({ n: false });

      await ok(publishPage("first"));
      expect((await live()).html).toContain("We open today");
      expect(await listed()).toEqual({ n: true });
    });

    it("refuses the first publish that a planned start overtook, so the next one has the offer", async () => {
      const startsAtUtc = soon(120);
      await plan("a", "offer", offer("tea", 20), { startsAtUtc, endsAtUtc: soon(3600) });
      onPublicationWrite = () => cron(startsAtUtc);
      expect((await publishPage("first")).status).toBe(409);
      expect(await pointer()).toBeNull();
      await ok(publishPage("again"));
      expect((await live()).offers).toEqual({ tea: 20 });
    });
  });

  describe("a live page", () => {
    beforeEach(async () => { await ok(publishPage("baseline")); });

    it("moves the page's clock to the zone the owner picked, at their publish and not before", async () => {
      const zone = async () => (await DB.prepare("SELECT timezone FROM business_pages WHERE id='sp'").first<{ timezone: string }>())!.timezone;
      const draft = (path: string, value: string) => DB.prepare(
        `UPDATE page_sections SET content_json = json_set(content_json, '${path}', ?) WHERE page_id='sp'`).bind(value).run();
      // Hours in another zone with no pick (a page from before): the clock stays as it was.
      await draft("$.openingWeek.timezone", "Asia/Dubai");
      await ok(publishPage("no-pick"));
      expect(await zone()).toBe("Africa/Cairo");
      expect((await live()).profile).toMatchObject({ pageTimeZone: "Africa/Cairo", openingWeek: { timezone: "Asia/Dubai" } });

      await draft("$.cafeTimeZone", "Asia/Riyadh");
      expect(await zone()).toBe("Africa/Cairo");
      await ok(publishPage("picked"));
      expect(await zone()).toBe("Asia/Riyadh");
      expect((await live()).profile).toMatchObject({ pageTimeZone: "Asia/Riyadh", openingWeek: { timezone: "Asia/Riyadh" } });
    });

    it("keeps an unpublished running offer and notice out of every publish the owner did not ask for", async () => {
      await inEditor("mine", "coffee", 10);
      await ownerPlan("note", "announcement", notice("Not yet published notice"), {}, { inEditor: true });
      const startsAtUtc = soon(120);
      const endsAtUtc = soon(240);
      await plan("planned", "offer", offer("tea", 20), { startsAtUtc, endsAtUtc });
      const unpublished = async (offers: Record<string, number>) => {
        const page = await live();
        expect(page.offers).toEqual(offers);
        expect(page.html).not.toContain("Not yet published notice");
      };

      await ok(call(`${ownerRoot}/catalog/products/cake/sold-out`, "PUT", { soldOut: true, idempotencyKey: "sold" }, owner));
      await unpublished({});
      await cron(startsAtUtc);
      await unpublished({ tea: 20 });
      const weekly = await plan("w", "weekly_hours", weeklyDraft);
      expect((await live()).html).toContain("07:00–18:00");
      await unpublished({ tea: 20 });
      await ok(call(`${root}/schedules/w/cancel`, "POST",
        { expectedRevision: weekly.revision, expectedGeneration: weekly.generation, idempotencyKey: "cancel-w" }));
      expect((await live()).html).toContain("10:30–20:30");
      await unpublished({ tea: 20 });
      await ok(call("/admin/businesses/sb/plan-tier", "PUT", { tier: 3, reason: "Upgrade", expectedRevision: 1 }));
      await unpublished({ tea: 20 });
      await cron(endsAtUtc);
      await unpublished({});

      await ok(publishPage("owner-publish"));
      const page = await live();
      expect(page.offers).toEqual({ coffee: 10 });
      expect(page.html).toContain("Not yet published notice");
    });

    it.each([
      { name: "an announcement", kind: "announcement", draft: notice("Live music tonight"), shows: { update: { message: "Live music tonight" } } },
      { name: "closed dates", kind: "availability_override", draft: { state: "closed" }, shows: { openOverride: "closed" } },
    ])("shows $name that starts now at once, alone", async ({ kind, draft, shows }) => {
      await inEditor("mine", "coffee", 10);
      await DB.prepare("UPDATE page_sections SET content_json = json_set(content_json, '$.about.body', 'Unpublished words') WHERE page_id='sp'").run();
      await ok(call(`${root}/catalog`, "PUT", { expectedRevision: 2, products: ["tea", "coffee", "cake", "juice"].map((id) => ({
        id, productCode: id, title: { en: id, ar: id }, options: [], priceMinor: 900, visible: true, priceVisible: true })) }));
      const before = await publicationCount();
      const publish = await ownerDraft("now", kind, draft, { startsAtUtc: soon(-1), endsAtUtc: soon(3600) });

      expect(await ok(publish())).toMatchObject({ state: "active", pagePublished: true });
      await ok(publish());

      expect(await publicationCount()).toBe(before + 1);
      const page = await live();
      expect(page.profile).toMatchObject(shows);
      expect(page.html).not.toContain("Unpublished words");
      expect(page.html).not.toContain("juice");
      expect(page.offers).toEqual({});
      expect(await listed()).toEqual({ mine: false, now: true });
    });

    it("shows an offer published to start now, and an edit of it, at once", async () => {
      const first = await ownerPlan("a", "offer", offer("tea", 20), { startsAtUtc: soon(-60), endsAtUtc: soon(7200) });
      expect((await live()).offers).toEqual({ tea: 20 });
      await ownerPlan("a", "offer", offer("tea", 30), { startsAtUtc: soon(-60), endsAtUtc: soon(7200) }, { previous: first });
      expect((await live()).offers).toEqual({ tea: 30 });
    });

    it("leaves one that starts later for its time", async () => {
      const before = await publicationCount();
      const answer = await ownerPlan("later", "announcement", notice("Next week"), { startsAtUtc: soon(3600), endsAtUtc: soon(7200) });
      expect(answer).toMatchObject({ state: "scheduled", pagePublished: true });
      expect(await publicationCount()).toBe(before);
    });

    it("keeps an offer saved in the page editor for the page's next Publish", async () => {
      const before = await publicationCount();
      expect(await inEditor("mine", "coffee", 10)).toMatchObject({ state: "active", pagePublished: true });
      expect(await publicationCount()).toBe(before);
      expect((await live()).offers).toEqual({});
      expect(await listed()).toEqual({ mine: false });
      await ok(publishPage("owner-publish"));
      expect((await live()).offers).toEqual({ coffee: 10 });
      expect(await listed()).toEqual({ mine: true });
    });

    // The same outcome as weekly hours: the publish answers an error, and nothing claims guests see it.
    it("answers an error when the page cannot be written, and the same request then shows it once", async () => {
      const publish = await ownerDraft("now", "announcement", notice("Live music tonight"));
      const before = await publicationCount();
      onPublicationWrite = async () => { throw new Error("injected_r2_failure"); };
      expect((await publish()).status).toBeGreaterThanOrEqual(500);
      expect(await publicationCount()).toBe(before);
      expect(await listed()).toEqual({ now: false });

      await ok(publish());
      await ok(publish());
      expect(await publicationCount()).toBe(before + 1);
      expect((await live()).html).toContain("Live music tonight");
      expect(await listed()).toEqual({ now: true });
    });

    it("shows both offers after the owner publishes the products", async () => {
      await inEditor("mine", "coffee", 10);
      await ok(call(`${root}/catalog`, "PUT", { expectedRevision: 2, products: ["tea", "coffee"].map((id) => ({
        id, productCode: id, title: { en: id, ar: id }, options: [], priceMinor: 600, visible: true, priceVisible: true })) }));
      await ok(call(`${ownerRoot}/catalog/publish`, "POST", { expectedRevision: 3 }, owner));
      expect((await live()).offers).toEqual({ coffee: 10 });
    });

    it.each([
      { name: "a new percentage in the page editor", change: (first: Saved) => inEditor("mine", "coffee", 50, soon(7200), first) },
      { name: "a later start", change: (first: Saved) => plan("mine", "offer", offer("coffee", 50), { startsAtUtc: soon(3600), endsAtUtc: soon(7200) }, first) },
    ])("keeps the published version of an offer the owner changed to $name", async ({ change }) => {
      const first = await plan("mine", "offer", offer("coffee", 10), { startsAtUtc: soon(-60), endsAtUtc: soon(7200) });
      await ok(publishPage("with-offer"));
      await change(first);
      const startsAtUtc = soon(120);
      await plan("planned", "offer", offer("tea", 20), { startsAtUtc, endsAtUtc: soon(7200) });
      await cron(startsAtUtc);
      expect((await live()).offers).toEqual({ coffee: 10, tea: 20 });
    });

    it("takes an offer off at once when it is ended while guests still see its earlier version", async () => {
      const first = await plan("mine", "offer", offer("coffee", 10), { startsAtUtc: soon(-60), endsAtUtc: soon(7200) });
      await ok(publishPage("with-offer"));
      const later = await plan("mine", "offer", offer("coffee", 50), { startsAtUtc: soon(3600), endsAtUtc: soon(7200) }, first);
      await ok(call(`${root}/schedules/mine/cancel`, "POST",
        { expectedRevision: later.revision, expectedGeneration: later.generation, idempotencyKey: "cancel-mine" }));
      expect((await live()).offers).toEqual({});
    });

    it("adds two planned starts due in one run and nothing else, also when the first try fails", async () => {
      await inEditor("mine", "coffee", 10);
      const startsAtUtc = soon(120);
      await plan("b", "offer", offer("tea", 20), { startsAtUtc, endsAtUtc: soon(7200) });
      await plan("c", "offer", offer("cake", 30), { startsAtUtc, endsAtUtc: soon(7200) });
      onPublicationWrite = async () => { throw new Error("injected_r2_failure"); };
      await cron(startsAtUtc);
      expect(await openWork()).toBeGreaterThan(0);
      await cron(startsAtUtc);
      // Both ends are still ahead; no start is left to retry.
      expect((await DB.prepare("SELECT COUNT(*) AS n FROM page_schedule_work WHERE transition='start' AND state!='completed'")
        .first<{ n: number }>())!.n).toBe(0);
      expect((await live()).offers).toEqual({ tea: 20, cake: 30 });
    });

    it("never shows an offer guests had not seen when its end comes", async () => {
      const endsAtUtc = soon(240);
      await inEditor("mine", "coffee", 10, endsAtUtc);
      await cron(endsAtUtc);
      expect((await live()).offers).toEqual({});
      expect(await stateOf("mine")).toBe("completed");
      expect(await openWork()).toBe(0);
      await ok(publishPage("owner-publish"));
      expect((await live()).offers).toEqual({});
    });

    // Publications made before the record was kept: every running schedule counts as already seen.
    it("counts running offers as seen when the live publication carries no record", async () => {
      await inEditor("mine", "coffee", 10);
      await DB.prepare("UPDATE page_publications SET snapshot_json = json_remove(snapshot_json, '$.scheduleEffects') WHERE page_id='sp'").run();
      const startsAtUtc = soon(120);
      await plan("planned", "offer", offer("tea", 20), { startsAtUtc, endsAtUtc: soon(7200) });
      await cron(startsAtUtc);
      expect((await live()).offers).toEqual({ coffee: 10, tea: 20 });
    });

    // Older pages hold a publication but no copy of the published content (migration 0047): their draft is used, as before.
    it("still starts a planned offer on a page with no copy of its published content", async () => {
      await DB.prepare("UPDATE page_sections SET published_content_json = NULL WHERE page_id='sp'").run();
      const startsAtUtc = soon(120);
      await plan("planned", "offer", offer("tea", 20), { startsAtUtc, endsAtUtc: soon(7200) });
      await cron(startsAtUtc);
      expect((await live()).offers).toEqual({ tea: 20 });
      expect(await stateOf("planned")).toBe("active");
    });
  });

  describe("a team member", () => {
    const PLANNED = ["page:read", "schedule:manage"];
    const signedIn = { "content-type": "application/json", "x-local-test-owner": "helper-subject", "x-local-test-owner-email": "helper@example.test" };
    const MENU = ["page:read", "catalog:products_edit", "catalog:taxonomy_edit", "catalog:offers_edit", "media:upload"];
    let membershipRevision: number;

    beforeEach(async () => {
      await DB.batch([
        DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
          VALUES ('hi','https://owner.cloudflareaccess.com','helper-subject','helper@example.test','helper@example.test','now','now')`),
        DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
          VALUES ('hm','hi','sb','staff',1,'now','now')`),
        DB.prepare("INSERT OR REPLACE INTO owner_business_grant_state(business_id,revision,updated_at) VALUES ('sb',1,'now')"),
      ]);
      membershipRevision = 1;
    });

    /** The owner saves the helper's switches with the real request. */
    async function grant(capabilities: string[]) {
      const state = await DB.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id='sb'").first<{ revision: number }>();
      const owners = await DB.prepare("SELECT grant_revision AS r FROM owner_memberships WHERE id='om'").first<{ r: number }>();
      await ok(call("/owner/businesses/sb/collaborators/hm/grants", "PUT", { pageId: "sp", expectedMembershipRevision: membershipRevision, capabilities },
        { ...owner, "x-owner-grant-revision": String(owners!.r), "x-expected-grant-revision": String(state!.revision), "idempotency-key": `grant-${membershipRevision}` }));
      membershipRevision += 1;
    }

    /** What the app sends for the helper: everything it has from discovery, the rest at its starting values. */
    async function helper(): Promise<Record<string, string>> {
      const { businesses } = await ok<{ businesses: Array<{ fences: { grantRevision: number; serviceRevision: number; pageGrantRevisions: Record<string, number> } }> }>(
        call("/owner/discovery", "GET", undefined, signedIn));
      const { grantRevision, serviceRevision, pageGrantRevisions } = businesses[0]!.fences;
      return { ...signedIn, "x-owner-grant-revision": String(grantRevision), "x-owner-service-revision": String(serviceRevision),
        "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-offers-module-revision": "1",
        "x-owner-page-publish-module-revision": "1", "x-owner-schedule-page-publish-module-revision": "1",
        "x-owner-page-grant-revision": String(pageGrantRevisions.sp) };
    }

    const save = (headers: Record<string, string>, id: string, productId: string, times: { startsAtUtc: string; endsAtUtc: string }, previous?: Saved, kind = "offer") =>
      call(`${ownerRoot}/schedules/${id}`, "PUT", { kind, expectedRevision: previous?.revision ?? 0, expectedGeneration: previous?.generation ?? 0,
        timezone: "UTC", allDay: false, draft: kind === "offer" ? offer(productId, 10) : notice("Hi"),
        idempotencyKey: `h-${id}-${previous?.revision ?? 0}-${times.endsAtUtc}`, ...times }, headers);
    const publish = (headers: Record<string, string>, id: string, saved: Saved, extra: object = { withPagePublish: true }) =>
      call(`${ownerRoot}/schedules/${id}/publish`, "POST", { expectedRevision: saved.revision, expectedGeneration: saved.generation,
        operationId: `h-pub-${id}-${saved.revision}`, idempotencyKey: `h-pub-${id}-${saved.revision}`, ...extra }, headers);
    const cancel = (headers: Record<string, string>, id: string, saved: Saved) =>
      call(`${ownerRoot}/schedules/${id}/cancel`, "POST", { expectedRevision: saved.revision, expectedGeneration: saved.generation,
        idempotencyKey: `h-cancel-${id}-${saved.revision}` }, headers);
    const refused = async (pending: Response | Promise<Response>, error: string) => expect(await ok(pending, 403)).toEqual({ error });

    it("opens pages with switches that were turned off and on again", async () => {
      await grant(MENU);
      await grant(["page:read"]);
      await grant(MENU);
      const headers = await helper();
      expect(headers["x-owner-page-grant-revision"]).toBe("3");
      for (const path of ["/draft", "/catalog", "/home"]) await ok(call(`${ownerRoot}${path}`, "GET", undefined, headers));
      // A copy from before the last change is still refused.
      await refused(call(`${ownerRoot}/draft`, "GET", undefined, { ...headers, "x-owner-page-grant-revision": "2" }), "stale_revision");
    });

    it("without the Offers switch reaches no offer", async () => {
      await grant(MENU.filter((one) => one !== "catalog:offers_edit"));
      const headers = await helper();
      await refused(call(`${ownerRoot}/schedules`, "GET", undefined, headers), "forbidden");
      await refused(save(headers, "a", "tea", { startsAtUtc: soon(-60), endsAtUtc: soon(3600) }), "forbidden");
    });

    it("with the Offers switch sees and saves offers only, and they wait for a Publish", async () => {
      await grant(MENU);
      const headers = await helper();
      await ownerPlan("n", "announcement", notice("Owner"), { startsAtUtc: soon(3600), endsAtUtc: soon(7200) });
      await refused(save(headers, "x", "tea", { startsAtUtc: soon(3600), endsAtUtc: soon(7200) }, undefined, "announcement"), "forbidden");
      // A device clock a little ahead still means now.
      const saved = await ok<Saved>(save(headers, "a", "tea", { startsAtUtc: soon(60), endsAtUtc: soon(3600) }));
      const before = await pointer();
      const published = await ok<Saved>(publish(headers, "a", saved));
      expect(published.state).toBe("active");
      expect(await pointer()).toBe(before);
      const { schedules } = await ok<{ schedules: Array<{ id: string }> }>(call(`${ownerRoot}/schedules`, "GET", undefined, headers));
      expect(schedules.map((item) => item.id)).toEqual(["a"]);
      const notNotice = (await DB.prepare("SELECT revision, generation FROM page_schedules WHERE id='n'").first<Saved>())!;
      await refused(cancel(headers, "n", notNotice), "forbidden");
      await refused(publish(headers, "n", notNotice), "forbidden");
      // Guests never saw it, so they may end it, with no republish.
      await ok(cancel(headers, "a", published));
      expect(await pointer()).toBe(before);
    });

    it("needs Publish changes for a later start, for an immediate publish, or to end or re-date what guests see", async () => {
      await grant(MENU);
      const headers = await helper();
      await refused(save(headers, "later", "cake", { startsAtUtc: soon(3600), endsAtUtc: soon(7200) }), "needs_publish_later");
      const endsAtUtc = soon(3600);
      const shown = await inEditor("a", "tea", 20, endsAtUtc);
      await ok(publishPage("owner-publish"));
      const before = await pointer();
      await refused(cancel(headers, "a", shown), "needs_publish_cancel");
      await refused(save(headers, "a", "tea", { startsAtUtc: soon(-60), endsAtUtc: soon(120) }, shown), "needs_publish_end");
      const changed = await ok<Saved>(save(headers, "a", "tea", { startsAtUtc: soon(-60), endsAtUtc }, shown));
      await refused(publish(headers, "a", changed, {}), "needs_publish_now");
      await ok(publish(headers, "a", changed));
      expect(await pointer()).toBe(before);
      expect((await live()).offers).toEqual({ tea: 20 });
    });

    it.each([
      { name: "Offers and Planned changes", switches: [...MENU, "schedule:manage"] },
      { name: "Planned changes alone", switches: PLANNED },
    ])("cannot move the end of a published offer or note with $name", async ({ switches }) => {
      await grant(switches);
      const headers = await helper();
      const endsAtUtc = soon(3600);
      const running = await inEditor("a", "tea", 20, endsAtUtc);
      const planned = await ownerPlan("n", "announcement", notice("Owner"), { startsAtUtc: soon(3600), endsAtUtc: soon(7200) });
      await ok(publishPage("owner-publish"));
      await refused(save(headers, "a", "tea", { startsAtUtc: soon(-60), endsAtUtc: soon(3600 + 2 * 86_400) }, running), "needs_publish_end");
      await refused(save(headers, "n", "tea", { startsAtUtc: soon(3600), endsAtUtc: soon(9000) }, planned, "announcement"), "needs_publish_end");
      await ok(publishPage("owner-publish-2"));
      expect((await DB.prepare("SELECT ends_at_utc AS at FROM page_schedules WHERE id='a'").first<{ at: string }>())!.at).toBe(endsAtUtc);
    });

    it("says that a saved date change is waiting, when a price change meets one", async () => {
      await grant(MENU);
      const headers = await helper();
      const shown = await inEditor("a", "tea", 20, soon(3600));
      await ok(publishPage("owner-publish"));
      const later = soon(7200);
      // The owner saves a new end and does not publish it.
      const moved = await ok<Saved>(call(`${ownerRoot}/schedules/a`, "PUT", { kind: "offer", expectedRevision: shown.revision,
        expectedGeneration: shown.generation, timezone: "UTC", allDay: false, startsAtUtc: soon(-60), endsAtUtc: later,
        draft: offer("tea", 20), idempotencyKey: "owner-moves-end" }, owner));
      await refused(save(headers, "a", "tea", { startsAtUtc: soon(-60), endsAtUtc: later }, moved), "needs_publish_dates_waiting");
    });

    it("says that marking an item sold out needs Publish changes, and marks nothing", async () => {
      await grant(MENU);
      const headers = await helper();
      await refused(call(`${ownerRoot}/catalog/products/cake/sold-out`, "PUT", { soldOut: true, idempotencyKey: "h-sold" }, headers), "needs_publish_sold_out");
      const { products } = await ok<{ products: Array<{ id: string; soldOutUntilUtc?: string | null }> }>(call(`${ownerRoot}/catalog`, "GET", undefined, owner));
      expect(products.find((product) => product.id === "cake")?.soldOutUntilUtc ?? null).toBeNull();
    });

    it("with Publish changes too handles offers fully", async () => {
      await grant([...MENU, "page:publish"]);
      const headers = await helper();
      const saved = await ok<Saved>(save(headers, "later", "cake", { startsAtUtc: soon(3600), endsAtUtc: soon(7200) }));
      const published = await ok<Saved>(publish(headers, "later", saved, {}));
      expect(published.state).toBe("scheduled");
      await ok(cancel(headers, "later", published));
    });
  });
});
