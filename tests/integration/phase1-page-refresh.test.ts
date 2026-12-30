// Refreshing every live page after a deploy (domain/page-refresh.ts, page-refresh-run.ts): the new code reaches each page from what
// guests see now, whatever the owner has not published stays held back, a run survives being cut short, and it can go back.
import { readFile, readdir } from "node:fs/promises";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app, { scheduled } from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { SCHEDULE_CATALOG_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import { PAGE_BEHIND_SQL } from "../../workers/phase1-foundation/src/domain/page-behind";
import { republishLivePage } from "../../workers/phase1-foundation/src/domain/schedule-republish";
import { continuePageRefresh, startPageRefresh, stepPageRefresh, type PageRefreshView } from "../../workers/phase1-foundation/src/domain/page-refresh-run";
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { pageVersionOf } from "../../workers/phase1-foundation/src/profile-ui/site/site-version";

const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const publicFolder = new URL("../../workers/phase1-foundation/public/", import.meta.url);
const CAFES = ["alef", "bayt", "cairo", "delta", "eden"];
const product = (id: string, priceMinor: number) => ({ id, productCode: id, title: { en: id, ar: id }, options: [], priceMinor, visible: true, priceVisible: true });
const menu = (cafe: string) => [product(`${cafe}-latte`, 9000), product(`${cafe}-mocha`, 9900)];
const profileOf = (name: string, extra: Record<string, unknown> = {}) => ({ ...northsideDemoProfile, businessName: name, brandName: name, ...extra });

/** Text a "deploy" adds to a site file, by its plain path; null makes the deployment lack the file. */
const deployed = new Map<string, string | null>();
const siteFiles = new Map<string, Promise<Buffer | null>>();
const ASSETS = { fetch: async (address: string) => {
  const path = new URL(address).pathname;
  const change = deployed.get(path);
  if (!siteFiles.has(path)) siteFiles.set(path, readFile(new URL(`.${path}`, publicFolder)).catch(() => null));
  const file = await siteFiles.get(path);
  if (!file || change === null) return new Response("missing", { status: 404 });
  return new Response(change ? Buffer.concat([file, Buffer.from(change)]) : new Uint8Array(file));
} };
const CART = "/profile-assets/site/cart.js";

let runtime: Miniflare, env: Env, plain: Env;
/** Runs once at the next write of a publication file, then clears itself. */
let onPublicationWrite: (() => Promise<void>) | null = null;
const reads: string[] = [], writes: string[] = [];
let round = 0;

const call = (path: string, method = "GET", body?: unknown, headers: Record<string, string> = staff) =>
  app.request(path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
async function ok<T = unknown>(pending: Response | Promise<Response>, status = 200): Promise<T> {
  const response = await pending;
  expect(response.status, await response.clone().text()).toBe(status);
  return await response.json() as T;
}
const root = (cafe: string) => `/admin/businesses/${cafe}/pages/${cafe}-page`;
const live = async (cafe: string) => (await env.DB.prepare(`SELECT p.published_publication_id AS id, p.publication_version AS latest, a.version, a.created_at AS createdAt,
    a.snapshot_json AS snapshot, a.html_key AS htmlKey FROM business_pages p JOIN page_publications a ON a.id=p.published_publication_id WHERE p.id=?`)
  .bind(`${cafe}-page`).first<{ id: string; latest: number; version: number; createdAt: string; snapshot: string; htmlKey: string }>())!;
const file = async (key: string) => (await plain.PUBLIC_OUTPUT.get(key))?.text();
const guest = async (cafe: string) => (await file(`b/${cafe}`))!;
async function publish(cafe: string) {
  const page = await env.DB.prepare("SELECT draft_revision AS revision FROM business_pages WHERE id=?").bind(`${cafe}-page`).first<{ revision: number }>();
  const id = `publish-${cafe}-${round += 1}`;
  await ok(call(`${root(cafe)}/publish`, "POST", { expectedDraftRevision: page!.revision, operationId: id, idempotencyKey: id }));
}
async function editDraft(cafe: string, content: unknown) {
  const page = await env.DB.prepare("SELECT draft_revision AS revision FROM business_pages WHERE id=?").bind(`${cafe}-page`).first<{ revision: number }>();
  await ok(call(`${root(cafe)}/sections/profile-view`, "PUT", { expectedRevision: page!.revision, content }));
}
/** A release that changes the cart script, so every page made before it is out of date. */
const deploy = () => { round += 1; for (const path of [CART, "/profile-assets/site/cart-order.js"]) deployed.set(path, `\n/* release ${round} */`); };
/** The page without the hashes in its code files' names. */
const unhashed = (html: string | undefined) => html!.replace(/\.[a-f0-9]{16}(\.(?:js|css))/g, "$1");
const start = (cafe = "alef") => ok<PageRefreshView>(call("/admin/page-refresh", "POST", { firstPageId: `${cafe}-page` }), 201);
const act = (view: PageRefreshView, name: string) => ok<PageRefreshView>(call(`/admin/page-refresh/${view.run!.id}/${name}`, "POST"));
const readRun = () => ok<PageRefreshView>(call("/admin/page-refresh"));
async function finish(view: PageRefreshView) {
  let now = view;
  for (let step = 0; step < 10 && ["first", "running", "undoing"].includes(now.run!.state); step += 1) now = await act(now, "step");
  return now;
}
async function cron() {
  const promises: Promise<unknown>[] = [];
  await scheduled({ scheduledTime: Date.now(), cron: SCHEDULE_CATALOG_CRON, noRetry() {} }, env,
    { waitUntil(promise: Promise<unknown>) { promises.push(promise); }, passThroughOnException() {} } as never);
  await Promise.all(promises);
}
/** Cairo gets everything a publish works out: a photo, a Wi-Fi code, stamps, a running offer and an item sold out. */
async function dress() {
  const photo = Uint8Array.from(atob(opaqueAvif), (character) => character.charCodeAt(0));
  const uploaded = await ok<{ id: string }>(app.request(`${root("cairo")}/media`, { method: "PUT", headers: { ...staff, "content-type": "image/avif" }, body: photo }, env), 201);
  await editDraft("cairo", profileOf("Cafe cairo", { gallery: [{ src: "", alt: "Room", mediaAssetId: uploaded.id }],
    wifi: { ssid: "Cairo", password: "12345678", qrSvg: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1 1\"><path d=\"M0 0h1v1z\"/></svg>" } }));
  await env.DB.prepare(`INSERT INTO loyalty_programs (business_id, enabled, stamps_needed, reward_en, reward_ar, updated_at) VALUES ('cairo',1,8,'Free latte','لاتيه مجاني','2026-12-01T00:00:00.000Z')`).run();
  const times = { startsAtUtc: new Date(Date.now() - 60_000).toISOString(), endsAtUtc: new Date(Date.now() + 7_200_000).toISOString() };
  const saved = await ok<{ revision: number; generation: number }>(call(`${root("cairo")}/schedules/deal`, "PUT", { kind: "offer", expectedRevision: 0, expectedGeneration: 0,
    timezone: "UTC", allDay: false, draft: { productIds: ["cairo-latte"], discount: { type: "percent", value: 20 } }, idempotencyKey: "save-deal", ...times }));
  await ok(call(`${root("cairo")}/schedules/deal/publish`, "POST", { expectedRevision: saved.revision, expectedGeneration: saved.generation, operationId: "deal", idempotencyKey: "deal" }));
}
/** Photo rows of a cafe's live version, which protect its photos from being deleted. */
const photos = async (cafe: string) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM publication_media pm JOIN business_pages p ON p.published_publication_id=pm.publication_id WHERE p.id=?").bind(`${cafe}-page`).first<{ n: number }>())!.n;
const allPhotoRows = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM publication_media").first<{ n: number }>())!.n;
const runRow = () => env.DB.prepare("SELECT * FROM page_refresh_runs ORDER BY started_at DESC LIMIT 1").first<Record<string, unknown>>();

beforeAll(async () => {
  runtime = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "page-refresh" },
    r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
  const DB = await runtime.getD1Database("DB");
  for (const name of (await readdir("infra/cloudflare/d1/migrations")).filter((entry) => entry.endsWith(".sql")).sort()) {
    const source = (await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8")).replace(/^\s*--.*$/gm, "").split(";")
      .map((part) => part.trim()).filter((part) => part && !/^PRAGMA\s+foreign_keys/i.test(part));
    await DB.batch(source.map((sql) => DB.prepare(sql)));
  }
  await DB.prepare(`INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES
    ('test-admin','administrator',1,'now','now'),('test-publisher','publisher',1,'now','now')`).run();
  const bucket = await runtime.getR2Bucket("PUBLIC_OUTPUT");
  const output = new Proxy(bucket, { get(target, property) {
    const value = Reflect.get(target, property, target) as unknown;
    if (typeof value !== "function") return value;
    return async (key: string, ...rest: unknown[]) => {
      if (property === "put") {
        writes.push(key);
        const hook = key.startsWith("publications/") ? onPublicationWrite : null;
        if (hook) { onPublicationWrite = null; await hook(); }
      } else reads.push(`${String(property)} ${key}`);
      return (value as (...args: unknown[]) => unknown).call(target, key, ...rest);
    };
  } });
  plain = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", CRON_SUBREQUEST_LIMIT: "10000", DB,
    PUBLIC_OUTPUT: bucket, PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"), LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"), ASSETS } as unknown as Env;
  env = { ...plain, PUBLIC_OUTPUT: output as unknown as Env["PUBLIC_OUTPUT"] };
  for (const [index, cafe] of CAFES.entries()) {
    await ok(call("/admin/businesses", "POST", { businessId: cafe, name: `Cafe ${cafe}`, imagePlanTier: index % 2 ? "T2" : "T3" }), 201);
      if (!(index % 2)) await env.DB.prepare("UPDATE businesses SET plan_pro=1 WHERE id=?").bind(cafe).run();
    // delta shows both languages, Arabic first
    const extra = cafe === "delta" ? { guestLanguage: "ar", languageSwitch: true } : {};
    await ok(call(`/admin/businesses/${cafe}/pages`, "POST", { pageId: `${cafe}-page`, title: "Main", slug: cafe, language: "en", templateId: "profile-default",
      initialProfile: profileOf(`Cafe ${cafe}`, extra) }), 201);
    await env.DB.prepare("UPDATE business_pages SET business_type_preset_id='restaurant' WHERE id=?").bind(`${cafe}-page`).run();
    await ok(call(`${root(cafe)}/catalog`, "PUT", { expectedRevision: 1, products: menu(cafe) }));
    await ok(call(`${root(cafe)}/catalog/publish`, "POST", { expectedRevision: 2 }));
    if (cafe === "cairo") await dress();
    await publish(cafe);
  }
}, 120_000);
afterAll(async () => { await runtime?.dispose(); });
beforeEach(async () => {
  deployed.clear(); onPublicationWrite = null;
  await env.DB.batch([env.DB.prepare("DELETE FROM page_refresh_pages"), env.DB.prepare("DELETE FROM page_refresh_runs")]);
  for (const cafe of CAFES) await publish(cafe);
  reads.length = 0; writes.length = 0;
});

describe("refreshing every live page after a deploy", () => {
  it("leaves every page as it is when the deploy changed nothing in it, down to the byte", async () => {
    const before = await Promise.all(CAFES.map(live));
    const pages = await Promise.all(CAFES.map(guest));
    const done = await finish(await act(await start(), "continue"));
    expect(done.run).toMatchObject({ state: "done", total: 5, unchanged: 5, refreshed: 0, skipped: 0, failed: 0 });
    expect(await Promise.all(CAFES.map(live))).toEqual(before);
    expect(await Promise.all(CAFES.map(guest))).toEqual(pages);
    // no file written, no photo read
    expect(writes).toEqual([]);
    expect(reads.filter((entry) => entry.includes("media/"))).toEqual([]);
    // what the pages above really carried
    const cairo = JSON.parse(before[2]!.snapshot) as { profile: Record<string, unknown>; scheduleEffects: unknown[] };
    expect(cairo.profile).toMatchObject({ loyalty: expect.anything(), wifi: { qrSvgPath: expect.stringContaining("/wifi-qr/") }, orderPlan: expect.anything() });
    expect(cairo.scheduleEffects).toHaveLength(1);
    expect(pages[2]).toContain("/media/");
    expect(await file("b/delta/en")).toBeTruthy();
  });

  it("makes one page, waits for staff, then brings the new code to the rest, and keeps the menu version", async () => {
    const old = await guest("bayt"), oldSnapshot = JSON.parse((await live("bayt")).snapshot) as unknown;
    deploy();
    const first = await start("cairo");
    expect(first.run).toMatchObject({ state: "check", refreshed: 1, firstPage: { business: "Cafe cairo", url: "/local/live/b/cairo" } });
    expect(await guest("bayt")).toBe(old);
    // the cron never goes past the check by itself
    await cron();
    expect(await guest("bayt")).toBe(old);

    const done = await finish(await act(first, "continue"));
    expect(done.run).toMatchObject({ state: "done", refreshed: 5, unchanged: 0, failed: 0 });
    const fresh = await guest("bayt");
    const cart = (html: string) => /cart\.([a-f0-9]{16})\.js/.exec(html)![1]!;
    expect(cart(fresh)).not.toBe(cart(old));
    expect(await file(`profile-assets/site/cart.${cart(fresh)}.js`)).toContain("/* release ");
    // only the code file's name moved: a guest with the page and a cart open is not told the menu changed
    expect(unhashed(fresh)).toBe(unhashed(old));
    expect(pageVersionOf(fresh)).toBe(pageVersionOf(old));
    expect(await file("b/bayt/v")).toBe(pageVersionOf(old));
    // the page still loads the exact files it had for a guest who has it open
    expect(await file(`profile-assets/site/cart.${cart(old)}.js`)).toBeTruthy();
    expect(JSON.parse((await live("bayt")).snapshot)).toEqual(oldSnapshot);
    // both languages, and the waiter page, follow
    for (const key of ["b/delta", "b/delta/en"]) expect(cart((await file(key))!), key).toBe(cart(fresh));
    expect(await file("b/bayt/waiter")).toContain(/cart-order\.[a-f0-9]{16}\.js/.exec(fresh)![0]);
    const said = await env.DB.prepare("SELECT operation, actor_id AS actor, COUNT(*) AS n FROM audit_events WHERE operation LIKE 'page_refresh.%' OR operation='publication.refresh' GROUP BY 1,2 ORDER BY 1").all();
    expect(said.results).toEqual(expect.arrayContaining([expect.objectContaining({ operation: "publication.refresh", actor: "test-admin", n: 5 })]));
    // a second run finds nothing to do
    expect((await finish(await act(await start(), "continue"))).run).toMatchObject({ unchanged: 5, refreshed: 0 });
  });

  it("costs a few files and no photo a page, and leaves no photo rows behind", async () => {
    await start();
    await act(await readRun(), "stop");
    const rows = await allPhotoRows();
    deploy();
    await start("bayt");
    await act(await readRun(), "stop");
    reads.length = 0; writes.length = 0;
    expect((await start("cairo")).run).toMatchObject({ refreshed: 1 });
    // its page and manifest, then what guests open: page, version file and waiter page (the new code files went with the page before)
    expect(writes.map((key) => key.replace(/publications\/.*\.(html|json)$/, "version.$1"))).toEqual(["version.html", "version.json", "b/cairo", "b/cairo/v", "b/cairo/waiter"]);
    expect(reads.filter((entry) => entry.includes("media/"))).toEqual([]);
    expect(reads.length).toBeLessThanOrEqual(13);
    expect(await allPhotoRows()).toBe(rows);
  });

  it("matches what a publish of the same content makes", async () => {
    deploy();
    await finish(await act(await start(), "continue"));
    const refreshed = await Promise.all([...CAFES.map(guest), file("b/delta/en"), file("b/alef/waiter")]);
    for (const cafe of CAFES) await publish(cafe);
    // a publish moves the order times' own clock and copies the Wi-Fi code to its own folder
    const settled = (html: string | undefined) => html!.replace(/"at":\d{13}/g, "").replace(/\/v\d+\/wifi-qr\//g, "/wifi-qr/").replace(/,"v":"[0-9a-f]{14}"/g, "");
    expect((await Promise.all([...CAFES.map(guest), file("b/delta/en"), file("b/alef/waiter")])).map(settled)).toEqual(refreshed.map(settled));
  });

  it("holds back everything the owner has not published, and the owner app still says so", async () => {
    const behind = async () => (await env.DB.prepare(`SELECT (${PAGE_BEHIND_SQL}) AS behind FROM business_pages p WHERE p.id='alef-page'`).first<{ behind: number }>())!.behind;
    expect(await behind()).toBe(0);
    const old = await guest("alef");
    const later = new Date(Date.now() + 1000).toISOString();
    const only = async (change: () => Promise<unknown>) => { await change(); expect(await behind()).toBe(1); };
    // the loyalty line alone, then the Wi-Fi form, the palette, the page's words and the menu
    await only(() => env.DB.prepare(`INSERT INTO loyalty_programs (business_id, enabled, stamps_needed, reward_en, reward_ar, updated_at)
      VALUES ('alef',1,8,'Free latte','لاتيه مجاني',?) ON CONFLICT(business_id) DO UPDATE SET enabled=1, updated_at=excluded.updated_at`).bind(later).run());
    deploy();
    let run = await start("alef");
    expect(run.run).toMatchObject({ state: "check", refreshed: 1 });
    expect(await behind(), "loyalty line still waiting").toBe(1);
    await act(run, "stop");
    await env.DB.prepare(`INSERT INTO wifi_forms (id,page_id,revision,enabled,retention_days,fields_json,updated_at) VALUES ('wf','alef-page',1,1,7,'[]',?)
      ON CONFLICT(page_id) DO UPDATE SET updated_at=excluded.updated_at`).bind(later).run();
    const palette = await env.DB.prepare("SELECT id FROM profile_palettes WHERE id != (SELECT palette_id FROM business_brand_settings WHERE business_id='alef') LIMIT 1").first<{ id: string }>();
    expect(palette).not.toBeNull();
    await env.DB.prepare("UPDATE business_brand_settings SET palette_id=?, revision=revision+1 WHERE business_id='alef'").bind(palette!.id).run();
    await editDraft("alef", profileOf("Unpublished name"));
    await ok(call(`${root("alef")}/catalog`, "PUT", { expectedRevision: 2, products: [product("alef-latte", 1), product("alef-secret", 2)] }));
    deploy();
    run = await start("alef");
    expect(run.run).toMatchObject({ state: "check", refreshed: 1 });
    const fresh = await guest("alef");
    expect(unhashed(fresh)).toBe(unhashed(old));
    expect(fresh).not.toContain("Unpublished name");
    expect(fresh).not.toContain("alef-secret");
    expect(await behind()).toBe(1);
    // for comparison, the republish the app already had takes the saved palette and loyalty line with it
    await republishLivePage(env, { businessId: "alef", pageId: "alef-page", actorId: "test-admin", idempotencyKey: "compare" }, "compare");
    expect(unhashed(await guest("alef"))).not.toBe(unhashed(old));
    // put the cafe back for the other tests
    await env.DB.batch([env.DB.prepare("DELETE FROM loyalty_programs WHERE business_id='alef'"), env.DB.prepare("DELETE FROM wifi_forms WHERE page_id='alef-page'")]);
    await editDraft("alef", profileOf("Cafe alef"));
    await ok(call(`${root("alef")}/catalog`, "PUT", { expectedRevision: 3, products: menu("alef") }));
    await ok(call(`${root("alef")}/catalog/publish`, "POST", { expectedRevision: 4 }));
  });

  it("refreshes a page from before the live content was kept, without its draft", async () => {
    await editDraft("eden", profileOf("Draft of an old page"));
    await env.DB.prepare("UPDATE page_sections SET published_content_json=NULL WHERE page_id='eden-page'").run();
    deploy();
    expect((await start("eden")).run).toMatchObject({ state: "check", refreshed: 1 });
    expect(await guest("eden")).toContain("Cafe eden");
    expect(await guest("eden")).not.toContain("Draft of an old page");
    await editDraft("eden", profileOf("Cafe eden"));
  });

  it("lists a page whose record is too old to draw from, and one that went offline, and goes on", async () => {
    await env.DB.prepare("UPDATE page_publications SET snapshot_json=json_remove(snapshot_json,'$.presentation') WHERE id=(SELECT published_publication_id FROM business_pages WHERE id='bayt-page')").run();
    const old = await guest("bayt");
    deploy();
    const done = await finish(await act(await start(), "continue"));
    expect(done.run).toMatchObject({ state: "done", refreshed: 4, skipped: 1 });
    expect(done.listed).toEqual([expect.objectContaining({ pageId: "bayt-page", business: "Cafe bayt", result: "skipped", reason: "old_version" })]);
    expect(await guest("bayt")).toBe(old);
  });

  it("stops at the first fault, changes nothing on that page, and goes on only when staff say so", async () => {
    deploy();
    const first = await start();
    // the release lacks a file the pages need
    deployed.set("/profile-assets/site/stamps.js", null);
    const old = await guest("bayt");
    const stopped = await act(first, "continue");
    expect(stopped.run).toMatchObject({ state: "stopped", refreshed: 1, failed: 1, errorCode: "refresh_site_file_missing" });
    expect(stopped.listed).toEqual([expect.objectContaining({ pageId: "bayt-page", result: "failed" })]);
    expect(await guest("bayt")).toBe(old);
    await cron();
    expect(await runRow()).toMatchObject({ state: "stopped", refreshed: 1 });
    deployed.delete("/profile-assets/site/stamps.js");
    expect((await finish(await act(stopped, "continue"))).run).toMatchObject({ state: "done", refreshed: 4, failed: 1 });
    // a new run picks up the page that failed
    expect((await finish(await act(await start(), "continue"))).run).toMatchObject({ state: "done", refreshed: 1, unchanged: 4 });
  });

  it("stops before any page when the first one is at fault", async () => {
    deployed.set("/profile-assets/site/stamps.js", null);
    const before = await Promise.all(CAFES.map(live));
    const stopped = await start();
    expect(stopped.run).toMatchObject({ state: "stopped", refreshed: 0, failed: 1 });
    expect((await call(`/admin/page-refresh/${stopped.run!.id}/continue`, "POST")).status).toBe(409);
    expect(await Promise.all(CAFES.map(live))).toEqual(before);
  });

  it("puts every page back, except one its owner published since", async () => {
    const before = await Promise.all(CAFES.map(live));
    const pages = await Promise.all([...CAFES.map(guest), file("b/delta/en")]);
    deploy();
    const done = await finish(await act(await start(), "continue"));
    expect(done.run).toMatchObject({ refreshed: 5 });
    await publish("eden");
    const eden = await live("eden");
    expect(await photos("cairo")).toBe(1);
    reads.length = 0;
    const undone = await finish(await act(done, "undo"));
    expect(undone.run).toMatchObject({ state: "undone", undone: 4, kept: 1 });
    expect(undone.listed).toEqual([expect.objectContaining({ pageId: "eden-page", result: "kept", reason: "published_since" })]);
    const after = await Promise.all(CAFES.map(live));
    for (const [index, cafe] of CAFES.entries()) {
      if (cafe === "eden") expect(after[index]).toEqual(eden);
      else {
        expect(after[index]!.id, cafe).toBe(before[index]!.id);
        expect(await guest(cafe), cafe).toBe(pages[index]);
      }
    }
    expect(await file("b/delta/en")).toBe(pages[5]);
    expect(await photos("cairo")).toBe(1);
    // and the owner can publish again as usual
    await publish("bayt");
    expect((await live("bayt")).version).toBe(before[1]!.latest + 2);
  });

  it("goes on where it was after being cut short, from the cron, with no page done twice", async () => {
    deploy();
    const first = await start();
    // cut while the third page's files are being written
    let written = 0;
    const cut = { ...env, PUBLIC_OUTPUT: new Proxy(env.PUBLIC_OUTPUT, { get(target, property) {
      const value = Reflect.get(target, property, target) as unknown;
      if (typeof value !== "function") return value;
      return (key: string, ...rest: unknown[]) => {
        if (property === "put" && key.startsWith("publications/cairo/") && (written += 1) === 1) return new Promise(() => {});
        return (value as (...args: unknown[]) => unknown).call(target, key, ...rest);
      };
    } }) } as Env;
    void continuePageRefresh(cut, { actorId: "test-admin", runId: first.run!.id });
    for (let wait = 0; wait < 200 && written === 0; wait += 1) await new Promise((resolve) => setTimeout(resolve, 25));
    expect(await runRow()).toMatchObject({ state: "running", refreshed: 2, cursor: "bayt-page" });
    // the dead driver still holds the run for two minutes, then the cron takes it
    await cron();
    expect(await runRow()).toMatchObject({ refreshed: 2 });
    await env.DB.prepare("UPDATE page_refresh_runs SET lease_until='2026-01-01T00:00:00.000Z'").run();
    await cron();
    expect(await runRow()).toMatchObject({ state: "done", refreshed: 5, unchanged: 0, failed: 0 });
    const twice = await env.DB.prepare("SELECT entity_id FROM audit_events WHERE operation='publication.refresh' GROUP BY json_extract(metadata_json,'$.pageId'), json_extract(metadata_json,'$.version') HAVING COUNT(*)>1").all();
    expect(twice.results).toEqual([]);
  });

  it("gives way to an owner who publishes at the same moment", async () => {
    deploy();
    const first = await start();
    await editDraft("bayt", profileOf("Published by the owner"));
    onPublicationWrite = () => publish("bayt");
    const done = await finish(await act(first, "continue"));
    // the owner's publish won, on the new code already, so the run found the page up to date
    expect(done.run).toMatchObject({ state: "done", refreshed: 4, unchanged: 1, failed: 0 });
    expect(await guest("bayt")).toContain("Published by the owner");
    await editDraft("bayt", profileOf("Cafe bayt"));
  });

  it("stops between pages when staff press Stop, even while a page is being made", async () => {
    deploy();
    const first = await start();
    const old = await guest("bayt");
    onPublicationWrite = async () => { await act(first, "stop"); };
    const stopped = await act(first, "continue");
    expect(stopped.run).toMatchObject({ state: "stopped", refreshed: 1, failed: 0 });
    expect(await guest("bayt")).toBe(old);
  });

  it("lets only one run be open, and only an administrator touch it", async () => {
    deploy();
    const first = await start();
    expect((await call("/admin/page-refresh", "POST", { firstPageId: "bayt-page" })).status).toBe(409);
    for (const headers of [{ ...staff, "x-local-test-staff": "test-publisher" }, { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "o@example.test" }]) {
      for (const [path, method] of [["", "GET"], ["/pages", "GET"], ["", "POST"], [`/${first.run!.id}/continue`, "POST"], [`/${first.run!.id}/undo`, "POST"], [`/${first.run!.id}/step`, "POST"]] as const) {
        const answer = await call(`/admin/page-refresh${path}`, method, method === "POST" ? { firstPageId: "bayt-page" } : undefined, headers);
        expect([401, 403], `${method} ${path}`).toContain(answer.status);
      }
    }
    expect((await runRow())).toMatchObject({ state: "check", refreshed: 1 });
    expect((await ok<{ pages: unknown[] }>(call("/admin/page-refresh/pages"))).pages).toHaveLength(5);
  });

  it("says when guest files could not be written, stops, and the cron repairs them", async () => {
    deploy();
    const broken = { ...env, PUBLIC_OUTPUT: new Proxy(env.PUBLIC_OUTPUT, { get(target, property) {
      const value = Reflect.get(target, property, target) as unknown;
      if (typeof value !== "function") return value;
      return (key: string, ...rest: unknown[]) => {
        if (property === "put" && key === "b/alef") throw new Error("r2 down");
        return (value as (...args: unknown[]) => unknown).call(target, key, ...rest);
      };
    } }) } as Env;
    const stopped = await startPageRefresh(broken, { actorId: "test-admin", firstPageId: "alef-page" });
    expect(stopped.run).toMatchObject({ state: "stopped", refreshed: 1, errorCode: "refresh_files_late" });
    await env.DB.prepare("UPDATE static_page_sync SET queued_at='2026-01-01T00:00:00.000Z'").run();
    await cron();
    expect(await guest("alef")).toContain(/cart\.[a-f0-9]{16}\.js/.exec((await file((await live("alef")).htmlKey))!)![0]);
    expect((await stepPageRefresh(env, stopped.run!.id)).run).toMatchObject({ state: "stopped" });
  });
});
