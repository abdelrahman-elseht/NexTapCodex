// The tap counter (Phase 3 task 5): the beacon's summary, the hourly rollup into D1 and the owner report.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import type { D1Database } from "@cloudflare/workers-types";
import { pageTapReport, parseTapSummary, rollupTaps, startOfDayIn, tapQuery, tapReport, writeTapSummary, type TapQuery } from "../../workers/phase1-foundation/src/domain/taps";
import { tapBeaconScript } from "../../workers/phase1-foundation/src/profile-ui/site/site-tap-beacon";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

describe("tap summary", () => {
  it("takes tracked buttons and items, and caps each count", () => {
    expect(parseTapSummary(JSON.stringify({ p: "page-1", a: { phone: 2, "social:instagram": 500 }, i: { "prod-9": 1 } }))).toEqual({
      pageId: "page-1", taps: [{ kind: "a", id: "phone", count: 2 }, { kind: "a", id: "social:instagram", count: 20 }, { kind: "p", id: "prod-9", count: 1 }],
    });
  });

  it("drops anything that is not a summary", () => {
    for (const body of ["", "nope", "[]", JSON.stringify({ p: "page-1" }), JSON.stringify({ p: "page 1", a: { phone: 1 } }),
      JSON.stringify({ p: "page-1", a: { "not-an-action": 1 } }), JSON.stringify({ p: "page-1", a: { phone: 0 } }),
      JSON.stringify({ p: "page-1", a: { phone: 1.5 } }), JSON.stringify({ p: "page-1", a: { phone: "1" } }),
      JSON.stringify({ p: "page-1", a: Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`branch:${i}`, 1])) }),
      JSON.stringify({ p: "page-1", a: { phone: 1 }, pad: "x".repeat(4100) })]) {
      expect(parseTapSummary(body)).toBeNull();
    }
  });

  it("packs a summary into one data point, and a second only past 20 keys (owner OK 2026-12-15, cost)", () => {
    const points: unknown[] = [];
    const dataset = { writeDataPoint: (point: unknown) => points.push(point) } as never;
    writeTapSummary(dataset, { pageId: "page-1", taps: [{ kind: "a", id: "phone", count: 3 }, { kind: "p", id: "prod-1", count: 2 }] });
    expect(points).toEqual([{ indexes: ["page-1"], blobs: ["a/phone", "p/prod-1"], doubles: [3, 2] }]);
    points.length = 0;
    const taps = Array.from({ length: 24 }, (_, i) => ({ kind: "p" as const, id: `prod-${i}`, count: 1 }));
    writeTapSummary(dataset, { pageId: "page-1", taps });
    expect(points).toHaveLength(2);
    expect((points[0] as { blobs: string[] }).blobs).toHaveLength(20);
    expect(points[1]).toEqual({ indexes: ["page-1"], blobs: ["p/prod-20", "p/prod-21", "p/prod-22", "p/prod-23"], doubles: [1, 1, 1, 1] });
  });
});

describe("local days", () => {
  it("finds where a local day starts, also on a clock-change day", () => {
    expect(new Date(startOfDayIn("2026-12-14", "Africa/Cairo")).toISOString()).toBe("2026-12-13T22:00:00.000Z");
    expect(new Date(startOfDayIn("2026-12-14", "UTC")).toISOString()).toBe("2026-12-14T00:00:00.000Z");
    // New York moves to summer time at 02:00 on Mar 8 2026: that day is 23 hours long.
    expect(startOfDayIn("2026-03-09", "America/New_York") - startOfDayIn("2026-03-08", "America/New_York")).toBe(23 * 3_600_000);
  });
});

const migrationsDirectory = resolve("infra/cloudflare/d1/migrations");

describe("rollup and report", () => {
  let miniflare: Miniflare;
  let db: D1Database;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "taps-test" } }));
    db = await miniflare.getD1Database("DB") as unknown as D1Database;
    for (const name of (await readdir(migrationsDirectory)).filter((file) => file.endsWith(".sql")).sort()) {
      const migration = (await readFile(join(migrationsDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await db.prepare(statement).run();
      }
    }
    const now = "2026-12-01T00:00:00Z";
    await db.batch([
      // biz is on tier 2 with Pro (analytics pack); lite is on tier 2 without it, so its page is never counted.
      db.prepare(`INSERT INTO businesses (id, name, status, image_plan_tier, plan_tier, plan_pro, created_at, updated_at)
        VALUES ('biz', 'Cafe', 'active', 'T2', 'T2', 1, ?, ?), ('lite', 'Kiosk', 'active', 'T2', 'T2', 0, ?, ?)`).bind(now, now, now, now),
      ...[["cairo-page", "Africa/Cairo", "biz"], ["ny-page", "America/New_York", "biz"], ["quiet-page", "Africa/Cairo", "biz"], ["lite-page", "Africa/Cairo", "lite"]]
        .map(([id, zone, business]) =>
          db.prepare(`INSERT INTO business_pages (id, business_id, title, slug, language, template_id, page_kind, parent_page_id, timezone, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'en', 'profile-default', ?, ?, ?, ?, ?)`)
            .bind(id, business, id, id, id === "ny-page" || id === "quiet-page" ? "branch" : "main", id === "ny-page" || id === "quiet-page" ? "cairo-page" : null, zone, now, now)),
      db.prepare(`INSERT INTO page_sections (id, page_id, section_kind, position, enabled, content_json, revision, updated_at)
        VALUES ('cairo-view', 'cairo-page', 'profile-view', 0, 1, ?, 1, ?)`).bind(JSON.stringify({ contact: { phone: "+201000000000", whatsapp: "+201000000000" } }), now),
    ]);
  });

  afterEach(async () => { await miniflare?.dispose(); });

  const env = () => ({ DB: db, TAPS_DATASET: "nextap_test_taps" });
  /** Old-layout rows (one key a point) answer the legacy query; packed rows answer the slot queries by slot. */
  function fakeQuery(rows: Array<Record<string, unknown>>, calls: Array<Record<string, string>>, slots: Array<Array<Record<string, unknown>>> = [], sql: string[] = []): TapQuery {
    return async (query, params) => {
      expect(query).toContain('FROM events.analyticsEngine."nextap_test_taps"');
      sql.push(query);
      if (query.includes("blob2 AS item")) { calls.push(params); return rows; }
      const slot = Number(/blob(\d+) AS tap/.exec(query)![1]);
      return slots[slot - 1] ?? [];
    };
  }

  it("waits 15 minutes after local midnight, then writes each finished day once per time zone", async () => {
    const calls: Array<Record<string, string>> = [];
    const rows = [{ page: "cairo-page", kind: "a", item: "phone", taps: 4 }, { page: "cairo-page", kind: "a", item: "whatsapp", taps: 1 },
      { page: "quiet-page", kind: "a", item: "phone", taps: 9 }, { page: "cairo-page", kind: "x", item: "phone", taps: 2 },
      { page: "ny-page", kind: "a", item: "phone", taps: 6 }, { page: "lite-page", kind: "a", item: "phone", taps: 3 },
      { page: "cairo-page", kind: "p", item: "prod-1", taps: 2 }];
    // 00:10 in Cairo on Dec 14: Dec 13 is not read yet; Dec 11 and 12 are caught up.
    const early = Date.parse("2026-12-13T22:10:00Z");
    const first = await rollupTaps(env(), early, fakeQuery(rows, calls));
    expect(first.filter((day) => day.startsWith("Africa/Cairo"))).toEqual(["Africa/Cairo 2026-12-12", "Africa/Cairo 2026-12-11"]);
    // 00:20 in Cairo: Dec 13 now; Dec 11 and 12 are done and not read again.
    calls.length = 0;
    const second = await rollupTaps(env(), Date.parse("2026-12-13T22:20:00Z"), fakeQuery(rows, calls));
    expect(second).toEqual(["Africa/Cairo 2026-12-13"]);
    expect(calls).toEqual([{ start: "2026-12-12T22:00:00.000Z", end: "2026-12-13T22:00:00.000Z" }]);
    const stored = await db.prepare("SELECT page_id, day, kind, item_id, taps FROM page_tap_days WHERE day = '2026-12-13' ORDER BY page_id, item_id").all();
    // Every page of a Pro business, buttons and items; not the page without Pro or bad rows; New York's Dec 13 has not ended yet.
    expect(stored.results).toEqual([
      { page_id: "cairo-page", day: "2026-12-13", kind: "a", item_id: "phone", taps: 4 },
      { page_id: "cairo-page", day: "2026-12-13", kind: "p", item_id: "prod-1", taps: 2 },
      { page_id: "cairo-page", day: "2026-12-13", kind: "a", item_id: "whatsapp", taps: 1 },
      { page_id: "quiet-page", day: "2026-12-13", kind: "a", item_id: "phone", taps: 9 },
    ]);
    expect(await rollupTaps(env(), Date.parse("2026-12-13T23:00:00Z"), fakeQuery(rows, []))).toEqual([]);
  });

  it("leaves a failed day undone and tries it at the next run, never adding to a day twice", async () => {
    const at = Date.parse("2026-12-14T06:00:00Z");
    const failing: TapQuery = async () => { throw new Error("analytics down"); };
    expect(await rollupTaps(env(), at, failing)).toEqual([]);
    const rows = [{ page: "cairo-page", kind: "a", item: "phone", taps: 4 }];
    expect((await rollupTaps(env(), at, fakeQuery(rows, []))).length).toBeGreaterThan(0);
    await db.prepare("DELETE FROM tap_rollup_days").run();
    await rollupTaps(env(), at, fakeQuery(rows, []));
    expect(await db.prepare("SELECT taps FROM page_tap_days WHERE page_id = 'cairo-page' AND day = '2026-12-13'").first("taps")).toBe(4);
  });

  it("adds old single-key points and packed points on the switch-over day, weighted by the sampling interval", async () => {
    const at = Date.parse("2026-12-14T06:00:00Z");
    const legacy = [{ page: "cairo-page", kind: "a", item: "phone", taps: 4 }, { page: "cairo-page", kind: "a/phone", item: "p/prod-1", taps: 7 }];
    const slots = [
      [{ page: "cairo-page", tap: "a/phone", taps: 3 }, { page: "cairo-page", tap: "a", taps: 4 }, { page: "cairo-page", tap: "x/phone", taps: 5 }],
      [{ page: "cairo-page", tap: "p/prod-1", taps: 2 }, { page: "cairo-page", tap: "phone", taps: 4 }, { page: "lite-page", tap: "a/phone", taps: 9 }],
      [{ page: "cairo-page", tap: "a/branch:2", taps: 1 }],
    ];
    const sql: string[] = [];
    await rollupTaps(env(), at, fakeQuery(legacy, [], slots, sql));
    const stored = await db.prepare("SELECT kind, item_id, taps FROM page_tap_days WHERE page_id = 'cairo-page' AND day = '2026-12-13' ORDER BY item_id").all();
    // phone: 4 from the old point plus 3 packed; old values read in a slot query and packed values read by the old query are ignored.
    expect(stored.results).toEqual([
      { kind: "a", item_id: "branch:2", taps: 1 },
      { kind: "a", item_id: "phone", taps: 7 },
      { kind: "p", item_id: "prod-1", taps: 2 },
    ]);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM page_tap_days WHERE page_id = 'lite-page'").first("n")).toBe(0);
    // Per zone and day: the old-layout query, then slots until one is empty (slot 4 here).
    const cairoDay = sql.slice(0, 5);
    expect(cairoDay.map((query) => /blob2 AS item|blob(\d+) AS tap/.exec(query)![0])).toEqual(["blob2 AS item", "blob1 AS tap", "blob2 AS tap", "blob3 AS tap", "blob4 AS tap"]);
    for (const query of sql) expect(query).toContain("SUM(_sample_interval * double");
  });

  it("does nothing without a dataset name or a way to query", async () => {
    expect(await rollupTaps({ DB: db }, Date.now(), fakeQuery([], []))).toEqual([]);
    expect(await rollupTaps(env(), Date.now(), null)).toEqual([]);
    expect(tapQuery(env())).toBeNull();
  });

  it("reports every button on the page with its total, 0 when nobody tapped, tapped items, and the newest counted day", async () => {
    await db.batch([
      db.prepare(`INSERT INTO page_tap_days (page_id, day, kind, item_id, taps, updated_at) VALUES
        ('cairo-page', '2026-12-10', 'a', 'phone', 2, 'x'), ('cairo-page', '2026-12-12', 'a', 'phone', 3, 'x'),
        ('cairo-page', '2026-11-01', 'a', 'phone', 40, 'x'), ('ny-page', '2026-12-12', 'a', 'phone', 7, 'x'),
        ('cairo-page', '2026-12-11', 'a', 'social:instagram', 1, 'x'), ('cairo-page', '2026-12-11', 'p', 'prod-1', 6, 'x')`),
      db.prepare("INSERT INTO tap_rollup_days (time_zone, day, rows, finished_at) VALUES ('Africa/Cairo', '2026-12-12', 1, 'x'), ('UTC', '2026-12-13', 0, 'x')"),
    ]);
    expect(await tapReport(db, { pageId: "cairo-page", fromDay: "2026-12-01", throughDay: "2026-12-14", actions: ["phone", "whatsapp"], timeZone: "Africa/Cairo" }))
      .toEqual({ status: "available", complete: true,
        actions: [{ action: "phone", count: 5 }, { action: "whatsapp", count: 0 }, { action: "social:instagram", count: 1 }],
        products: [{ productId: "prod-1", count: 6 }], countedThrough: "2026-12-12" });
    const page = await pageTapReport(db, { businessId: "biz", pageId: "cairo-page", fromDay: "2026-12-01", throughDay: "2026-12-14" });
    expect(page).toMatchObject({ pageName: "cairo-page", timeZone: "Africa/Cairo", countedThrough: "2026-12-12", status: "available",
      // Tier 2 has the menu, so its "catalog" button is listed too.
      report: { actions: [{ action: "phone", count: 5 }, { action: "whatsapp", count: 0 }, { action: "catalog", count: 0 },
        { action: "social:instagram", count: 1 }] } });
    expect(await pageTapReport(db, { businessId: "lite", pageId: "lite-page", fromDay: "2026-12-01", throughDay: "2026-12-14" }))
      .toMatchObject({ status: "not_in_plan", requiredTier: 1, requiredPro: true });
    expect(await pageTapReport(db, { businessId: "other", pageId: "cairo-page", fromDay: "2026-12-01", throughDay: "2026-12-14" })).toBeNull();
    await expect(pageTapReport(db, { businessId: "biz", pageId: "cairo-page", fromDay: "2026-12-14", throughDay: "2026-12-01" })).rejects.toThrow();
    await expect(pageTapReport(db, { businessId: "biz", pageId: "cairo-page", fromDay: "2026-13-01", throughDay: "2026-12-01" })).rejects.toThrow();
    // "Last N days" on the café's calendar: 23:30 UTC on Dec 11 is already Dec 12 in Cairo, so the 3 days are Dec 10 to 12,
    // whatever the phone's own time zone (job 7)
    const last = await pageTapReport(db, { businessId: "biz", pageId: "cairo-page", lastDays: 3, now: new Date("2026-12-11T23:30:00Z") });
    expect(last).toMatchObject({ report: { actions: expect.arrayContaining([{ action: "phone", count: 5 }, { action: "social:instagram", count: 1 }]) } });
    const twoDays = await pageTapReport(db, { businessId: "biz", pageId: "cairo-page", lastDays: 2, now: new Date("2026-12-11T21:30:00Z") });
    expect(twoDays).toMatchObject({ report: { actions: expect.arrayContaining([{ action: "phone", count: 2 }]) } });
    await expect(pageTapReport(db, { businessId: "biz", pageId: "cairo-page", lastDays: 0 })).rejects.toThrow();
  });
});

describe("Analytics SQL access", () => {
  it("prefers the binding, which needs no token", async () => {
    const seen: unknown[] = [];
    const query = tapQuery({ DB: {} as D1Database, ANALYTICS_SQL: { query: async (request) => { seen.push(request); return { data: [{ taps: 1 }] }; } } });
    expect(await query!("SELECT 1 WHERE timestamp >= $start", { start: "a" })).toEqual([{ taps: 1 }]);
    expect(seen).toEqual([{ query: "SELECT 1 WHERE timestamp >= $start", params: { start: "a" } }]);
  });

  it("falls back to the HTTP endpoint with a read token, scoped to the account", async () => {
    let sent: { url: string; init: RequestInit } | undefined;
    const fetcher = (async (url: string, init: RequestInit) => { sent = { url, init }; return Response.json({ data: [{ taps: 2 }] }); }) as unknown as typeof fetch;
    const query = tapQuery({ DB: {} as D1Database, ANALYTICS_READ_TOKEN: "read-token", ANALYTICS_ACCOUNT_ID: "acct" }, fetcher);
    expect(await query!("SELECT 1 FROM x WHERE timestamp >= $start", { start: "a" })).toEqual([{ taps: 2 }]);
    expect(sent!.url).toBe("https://api.cloudflare.com/client/v4/analytics/sql");
    expect(JSON.parse(String(sent!.init.body))).toEqual({ query: "SELECT 1 FROM x WHERE accountTag = $account AND timestamp >= $start", params: { start: "a", account: "acct" } });
    const failing = tapQuery({ DB: {} as D1Database, ANALYTICS_READ_TOKEN: "t", ANALYTICS_ACCOUNT_ID: "a" }, (async () => new Response("no", { status: 403 })) as unknown as typeof fetch);
    await expect(failing!("SELECT 1 WHERE x", {})).rejects.toThrow("analytics_sql_403");
  });
});

describe("tap endpoint", () => {
  it("always answers 204 and writes only a valid summary", async () => {
    const points: unknown[] = [];
    const env = { APP_ENV: "local", LOCAL_TEST_AUTH: "false", TAPS: { writeDataPoint: (point: unknown) => points.push(point) } } as unknown as Env;
    const send = (body: string) => app.request("/api/taps", { method: "POST", headers: { "content-type": "text/plain", "content-length": String(body.length) }, body }, env);
    const good = await send(JSON.stringify({ p: "page-1", a: { phone: 2 } }));
    expect(good.status).toBe(204);
    expect(good.headers.get("cache-control")).toBe("no-store");
    expect((await send("garbage")).status).toBe(204);
    expect(points).toEqual([{ indexes: ["page-1"], blobs: ["a/phone"], doubles: [2] }]);
  });
});

describe("beacon", () => {
  it("is only on Pro pages, and never in the editor", () => {
    expect(tapBeaconScript("page-1", false, false)).toBe("");
    expect(tapBeaconScript("page-1", undefined, false)).toBe("");
    expect(tapBeaconScript(undefined, true, false)).toBe("");
    expect(tapBeaconScript("page-1", true, true)).toBe("");
    expect(tapBeaconScript("page-1", true, false)).toMatch(/^<script data-p="page-1">.*<\/script>$/);
  });

  it("counts taps on buttons and menu items and sends one summary when the page is hidden, then nothing more", () => {
    const tag = tapBeaconScript("page-1", true, false);
    const code = tag.slice(tag.indexOf(">") + 1, -"</script>".length);
    const listeners: Record<string, (event?: unknown) => void> = {};
    const fire = (name: string, event?: unknown) => listeners[name]!(event);
    const docListeners: Record<string, () => void> = {};
    const sent: Array<[string, string]> = [];
    const document = { currentScript: { dataset: { p: "page-1" } }, visibilityState: "visible",
      addEventListener: (name: string, fn: () => void) => { docListeners[name] = fn; } };
    const tracked = (action: string) => ({ closest: () => ({ dataset: { analyticsAction: action } }) });
    const item = (id: string) => ({ closest: () => ({ dataset: { i: id } }) });
    runInNewContext(code, { document, navigator: { sendBeacon: (url: string, body: string) => { sent.push([url, body]); return true; } },
      addEventListener: (name: string, fn: (event?: unknown) => void) => { listeners[name] = fn; }, JSON });
    fire("click", { target: tracked("phone") });
    fire("click", { target: tracked("phone") });
    fire("click", { target: { closest: () => null } });
    fire("click", { target: tracked("whatsapp") });
    fire("click", { target: item("prod-9") });
    document.visibilityState = "hidden";
    docListeners.visibilitychange!();
    fire("pagehide");
    expect(sent).toEqual([["/api/taps", JSON.stringify({ p: "page-1", a: { phone: 2, whatsapp: 1 }, i: { "prod-9": 1 } })]]);
    expect(parseTapSummary(sent[0]![1])).not.toBeNull();
  });
});
