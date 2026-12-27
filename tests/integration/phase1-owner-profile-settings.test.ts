import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import { contentPrint, orderModesPart, wifiFormPart, wifiNetworkPart } from "../../workers/phase1-foundation/src/domain/content-print";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const base = "/owner/businesses/nb/pages/np";
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };

describe("owner profile settings: Wi-Fi network, order types, sparse drafts", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-owner-profile-settings" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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
    await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','nb','owner',3,'now','now')`),
      DB.prepare("UPDATE business_pages SET business_type_preset_id='restaurant' WHERE id='np'"),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  it("saves the Wi-Fi network name and password in the draft and publication", async () => {
    const read = await app.request(`${base}/wifi-network`, { headers: owner }, env);
    expect(read.status).toBe(200);
    const before = await read.json() as { draftRevision: number; entitled: boolean; ssid: string };
    expect(before).toMatchObject({ entitled: true, ssid: "Northside-Guest" });
    expect(before).not.toHaveProperty("qrSvg");

    const short = await app.request(`${base}/wifi-network`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: before.draftRevision, ssid: "Cafe", password: "short" }) }, env);
    expect(short.status).toBe(422);
    expect(await short.json()).toEqual({ error: "invalid_wifi_password" });

    const saved = await app.request(`${base}/wifi-network`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: before.draftRevision, ssid: " Cafe Guest ", password: "cafe-guest-2026" }) }, env);
    expect(saved.status).toBe(200);
    expect(saved.headers.get("cache-control")).toBe("private, no-store");
    expect(await saved.json()).toMatchObject({ draftRevision: before.draftRevision + 1, ssid: "Cafe Guest", password: "cafe-guest-2026" });

    const stale = await app.request(`${base}/wifi-network`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: before.draftRevision, ssid: "Other", password: null }) }, env);
    expect(stale.status).toBe(409);

    const content = await env.DB.prepare("SELECT content_json FROM page_sections WHERE page_id='np' AND section_kind='profile-view'").first<{ content_json: string }>();
    expect(JSON.parse(content!.content_json).wifi).toMatchObject({ ssid: "Cafe Guest", password: "cafe-guest-2026" });
    expect(JSON.parse(content!.content_json).wifi).not.toHaveProperty("qrSvg");

    const published = await app.request(`${base}/publish`, { method: "POST", headers: owner,
      body: JSON.stringify({ expectedDraftRevision: before.draftRevision + 1, operationId: "publish-wifi", idempotencyKey: "publish-wifi" }) }, env);
    expect(published.status).toBe(200);
    const page = await app.request("/local/live/b/main", {}, env);
    expect(page.status).toBe(200);
    const json = (await page.text()).match(/<script type="application\/json" id="nextap-site-data">([\s\S]*?)<\/script>/)?.[1];
    expect(JSON.parse(json!).page.wifi).toMatchObject({ ssid: "Cafe Guest", password: "cafe-guest-2026" });
    expect(JSON.parse(json!).page.wifi).not.toHaveProperty("qrSvg");
  });

  it("stores the generated QR SVG, publishes it as its own file, and clears it when a save brings none", async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 49 49"><defs><linearGradient id="g"><stop offset="0" stop-color="#B88A32"/></linearGradient></defs><rect width="49" height="49" fill="#fff"/><path fill="url(#g)" d="M4 4h7v7h-7z"/></svg>';
    const before = await (await app.request(`${base}/wifi-network`, { headers: owner }, env)).json() as { draftRevision: number };

    const invalid = await app.request(`${base}/wifi-network`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: before.draftRevision, ssid: "Cafe Guest", password: "cafe-guest-2026", qrSvg: svg.replace("</svg>", "<script>1</script></svg>") }) }, env);
    expect(invalid.status).toBe(422);
    expect(await invalid.json()).toEqual({ error: "invalid_wifi_qr" });

    const saved = await app.request(`${base}/wifi-network`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: before.draftRevision, ssid: "Cafe Guest", password: "cafe-guest-2026", qrSvg: svg }) }, env);
    expect(saved.status).toBe(200);
    const content = await env.DB.prepare("SELECT content_json FROM page_sections WHERE page_id='np' AND section_kind='profile-view'").first<{ content_json: string }>();
    expect(JSON.parse(content!.content_json).wifi).toMatchObject({ ssid: "Cafe Guest", qrSvg: svg });

    const published = await app.request(`${base}/publish`, { method: "POST", headers: owner,
      body: JSON.stringify({ expectedDraftRevision: before.draftRevision + 1, operationId: "publish-wifi-qr", idempotencyKey: "publish-wifi-qr" }) }, env);
    expect(published.status).toBe(200);
    const page = await app.request("/local/live/b/main", {}, env);
    const html = await page.text();
    const json = html.match(/<script type="application\/json" id="nextap-site-data">([\s\S]*?)<\/script>/)?.[1];
    const qrSvgPath = JSON.parse(json!).page.wifi.qrSvgPath as string;
    expect(qrSvgPath).toMatch(/^\/publications\/.+\/v\d+\/wifi-qr\/[a-f0-9]{64}\.svg$/);
    expect(html).not.toContain(svg);
    expect(JSON.parse(json!).page.wifi).not.toHaveProperty("qrSvg");

    const file = await app.request(qrSvgPath, {}, env);
    expect(file.status).toBe(200);
    expect(file.headers.get("content-type")).toBe("image/svg+xml");
    expect(await file.text()).toBe(svg);

    const changed = await app.request(`${base}/wifi-network`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: before.draftRevision + 1, ssid: "Cafe Guest", password: "new-cafe-2026" }) }, env);
    expect(changed.status).toBe(200);
    const after = await env.DB.prepare("SELECT content_json FROM page_sections WHERE page_id='np' AND section_kind='profile-view'").first<{ content_json: string }>();
    expect(JSON.parse(after!.content_json).wifi).not.toHaveProperty("qrSvg");
  });

  it("loads a draft that still holds an old QR SVG, and drops it on the next network save", async () => {
    const draft = await env.DB.prepare("SELECT draft_revision AS revision FROM business_pages WHERE id='np'").first<{ revision: number }>();
    const legacySvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21"></svg>';
    const legacy = await app.request(`${base}/sections/profile-view`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: draft!.revision, content: { wifi: { slug: "wifi", ssid: "Northside-Guest", qrSvg: legacySvg } } }) }, env);
    expect(legacy.status).toBe(200);

    const read = await app.request(`${base}/wifi-network`, { headers: owner }, env);
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ ssid: "Northside-Guest" });

    const saved = await app.request(`${base}/wifi-network`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: draft!.revision + 1, ssid: "Northside-Guest", password: null }) }, env);
    expect(saved.status).toBe(200);
    const content = await env.DB.prepare("SELECT content_json FROM page_sections WHERE page_id='np' AND section_kind='profile-view'").first<{ content_json: string }>();
    expect(JSON.parse(content!.content_json).wifi).not.toHaveProperty("qrSvg");
  });

  it("rejects a QR SVG sent in the network body, since the owner app no longer makes one", async () => {
    const network = await app.request(`${base}/wifi-network`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: 1, ssid: "Cafe", password: null, qrSvg: "<svg/>" }) }, env);
    expect(network.status).not.toBe(200);
    const read = await app.request(`${base}/wifi-network`, { headers: owner }, env);
    expect(await read.json()).toMatchObject({ draftRevision: 1, ssid: "Northside-Guest" });
  });

  it("refuses Wi-Fi network writes without the owner's fences and without a Wi-Fi entitlement", async () => {
    const denied = await app.request(`${base}/wifi-network`, { method: "PUT", headers: { ...owner, "x-owner-grant-revision": "2" },
      body: JSON.stringify({ expectedRevision: 1, ssid: "Cafe", password: null }) }, env);
    expect(denied.status).toBe(403);

    await env.DB.prepare("UPDATE business_feature_entitlements SET enabled=0 WHERE business_id='nb' AND feature_id='wifi_leads'").run();
    const notEntitled = await app.request(`${base}/wifi-network`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: 1, ssid: "Cafe", password: null }) }, env);
    expect(notEntitled.status).toBe(403);
    expect(await notEntitled.json()).toEqual({ error: "wifi_leads_not_entitled" });
  });

  it("takes a save sent as the page closed, whether the earlier one landed or not, and refuses it after anyone else's", async () => {
    const put = async (path: string, body: object) => app.request(`${base}${path}`, { method: "PUT",
      headers: { ...owner, "x-owner-wifi-form-module-revision": "1" }, body: JSON.stringify(body) }, env);
    const { draftRevision: from } = await (await app.request(`${base}/wifi-network`, { headers: owner }, env)).json() as { draftRevision: number };
    const first = { ssid: "Cafe", password: "first-pass-1" }, second = { ssid: "Cafe", password: "second-pass-2" };
    const after = [contentPrint(wifiNetworkPart(first))];

    // Neither has landed: the newer one is taken from the same revision.
    expect((await put("/wifi-network", { expectedRevision: from, ...first })).status).toBe(200);
    // The earlier one landed first: taken too.
    expect((await put("/wifi-network", { expectedRevision: from, ...second, after })).status).toBe(200);
    // What is stored is no longer the earlier one: someone else saved.
    expect((await put("/wifi-network", { expectedRevision: from, ssid: "Old", password: null, after })).status).toBe(409);

    const modes = { orderModes: ["pickup"], orderTimes: {} };
    const revision = (await (await app.request(`${base}/order-modes`, { headers: owner }, env)).json() as { draftRevision: number }).draftRevision;
    expect((await put("/order-modes", { expectedRevision: revision, ...modes })).status).toBe(200);
    const later = { expectedRevision: revision, orderModes: ["pickup"], orderTimes: { pickup: { kind: "always" } } };
    expect((await put("/order-modes", { ...later, after: [contentPrint(orderModesPart(["delivery"], {}))] })).status).toBe(409);
    expect((await put("/order-modes", { ...later, after: [contentPrint(orderModesPart(modes.orderModes, modes.orderTimes))] })).status).toBe(200);

    // A price typed on the page and an order type changed, both unanswered: the page save that lands second carries the
    // order types and names them.
    const draft = async () => await (await app.request(`${base}/draft`, { headers: owner }, env)).json() as
      { draftRevision: number; sections: Array<{ kind: string; content: Record<string, unknown> }> };
    const before = await draft();
    const content = before.sections.find((section) => section.kind === "profile-view")!.content;
    const chosen = { orderModes: ["delivery"], orderTimes: {} };
    expect((await put("/order-modes", { expectedRevision: before.draftRevision, ...chosen })).status).toBe(200);
    const price = { expectedRevision: before.draftRevision, content: { ...content, ...chosen, orderCharges: { delivery: { deliveryFeeMinor: 4500 } } } };
    expect((await put("/sections/profile-view", price)).status).toBe(409);
    expect((await put("/sections/profile-view", { ...price, after: [contentPrint(orderModesPart(["pickup"], {}))] })).status).toBe(409);
    expect((await put("/sections/profile-view", { ...price, after: [contentPrint(orderModesPart(chosen.orderModes, chosen.orderTimes))] })).status).toBe(200);
    expect((await draft()).sections.find((section) => section.kind === "profile-view")!.content).toMatchObject({ orderModes: ["delivery"], orderCharges: price.content.orderCharges });

    const form = { enabled: true, retentionDays: 3, fields: [{ name: "name", type: "text" as const, required: true, label: "Your name" }] };
    const start = (await (await app.request(`${base}/wifi-form`, { headers: { ...owner, "x-owner-wifi-form-module-revision": "1" } }, env)).json() as { revision: number }).revision;
    expect((await put("/wifi-form", { expectedRevision: start, ...form })).status).toBe(200);
    const next = { expectedRevision: start, ...form, retentionDays: 4 };
    expect((await put("/wifi-form", next)).status).toBe(409);
    expect((await put("/wifi-form", { ...next, after: [contentPrint(wifiFormPart(form))] })).status).toBe(200);
  });

  it("stores a non-empty subset of the preset order types and rejects anything else", async () => {
    const initial = await (await app.request(`${base}/order-modes`, { headers: owner }, env)).json() as { draftRevision: number; presetOrderModes: string[]; orderModes: string[] };
    expect(initial).toMatchObject({ presetOrderModes: ["onsite", "pickup", "delivery"], orderModes: ["onsite", "pickup", "delivery"], tableOrders: true });

    const onlyPickup = await app.request(`${base}/order-modes`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: initial.draftRevision, orderModes: ["pickup", "delivery"] }) }, env);
    expect(onlyPickup.status).toBe(200);
    expect(await onlyPickup.json()).toMatchObject({ orderModes: ["pickup", "delivery"] });
    const afterSave = await (await app.request(`${base}/order-modes`, { headers: owner }, env)).json() as { draftRevision: number; orderModes: string[]; tableOrders: boolean };
    expect(afterSave.orderModes).toEqual(["pickup", "delivery"]);
    // A restaurant with on-site switched off has no tables: the owner app hides the table count and waiter tables.
    expect(afterSave.tableOrders).toBe(false);

    for (const orderModes of [[], ["pickup", "pickup"], ["drive_thru"]]) {
      const rejected = await app.request(`${base}/order-modes`, { method: "PUT", headers: owner,
        body: JSON.stringify({ expectedRevision: afterSave.draftRevision, orderModes }) }, env);
      expect(rejected.status).toBe(422);
      expect(await rejected.json()).toEqual({ error: "invalid_order_modes" });
    }
  });

  it("does not offer order types on a plan without the cart", async () => {
    await env.DB.prepare("UPDATE businesses SET plan_tier='T1' WHERE id='nb'").run();
    const response = await app.request(`${base}/order-modes`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: 1, orderModes: ["pickup"] }) }, env);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "cart_not_entitled" });
  });

  it("saves sparse drafts and reports the missing publish sections at publish time", async () => {
    const draft = await env.DB.prepare("SELECT draft_revision AS revision FROM business_pages WHERE id='np'").first<{ revision: number }>();
    const sparse = await app.request(`${base}/sections/profile-view`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: draft!.revision, content: { businessName: "Sparse cafe" } }) }, env);
    expect(sparse.status).toBe(200);

    const publish = await app.request(`${base}/publish`, { method: "POST", headers: owner,
      body: JSON.stringify({ expectedDraftRevision: draft!.revision + 1, operationId: "publish-sparse", idempotencyKey: "publish-sparse" }) }, env);
    expect(publish.status).toBe(422);
    expect(await publish.json()).toEqual({ error: "profile_view_invalid", missing: ["contact-actions"] });
  });

  it("shows the Northside demo on the local demo slug, with the pager target, and the saved page elsewhere", async () => {
    await app.request(`${base}/sections/profile-view`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: (await env.DB.prepare("SELECT draft_revision AS r FROM business_pages WHERE id='np'").first<{ r: number }>())!.r,
        content: { ...northsideDemoProfile, businessName: "Saved cafe" } }) }, env);
    const revision = (await env.DB.prepare("SELECT draft_revision AS r FROM business_pages WHERE id='np'").first<{ r: number }>())!.r;
    const published = await app.request(`${base}/publish`, { method: "POST", headers: owner,
      body: JSON.stringify({ expectedDraftRevision: revision, operationId: "publish-demo-slug", idempotencyKey: "publish-demo-slug" }) }, env);
    expect(published.status).toBe(200);
    expect(await (await app.request("/local/live/b/main", {}, env)).text()).toContain("Saved cafe");

    const demoEnv = { ...env, LOCAL_DEMO_PAGE_SLUG: "main" };
    const html = await (await app.request("/local/live/b/main", {}, demoEnv)).text();
    expect(html).toContain(northsideDemoProfile.businessName);
    expect(html).not.toContain("Saved cafe");
    const json = html.match(/<script type="application\/json" id="nextap-site-data">([\s\S]*?)<\/script>/)?.[1];
    expect(JSON.parse(json!).publicPageSlug).toBe("main");
    expect((await app.request("/local/live/b/missing", {}, demoEnv)).status).toBe(404);
  });
  it("keeps the owner-only Vodafone Cash and order charges when a collaborator saves the profile, while the owner can change them", async () => {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('ci','https://owner.cloudflareaccess.com','collab-subject','collab@example.test','collab@example.test','now','now')`),
      env.DB.prepare("INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('cm','ci','nb','staff',3,'now','now')"),
      env.DB.prepare("INSERT INTO owner_page_grants(membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('cm','nb','np','page:read',1,1,'now')"),
      env.DB.prepare("INSERT INTO owner_page_grants(membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('cm','nb','np','page:edit',1,1,'now')"),
    ]);
    const collaborator = { ...owner, "x-local-test-owner": "collab-subject", "x-local-test-owner-email": "collab@example.test", "x-owner-page-grant-revision": "1" };
    const revisionNow = async () => (await env.DB.prepare("SELECT draft_revision AS r FROM business_pages WHERE id='np'").first<{ r: number }>())!.r;
    const stored = async () => JSON.parse((await env.DB.prepare("SELECT content_json FROM page_sections WHERE page_id='np' AND section_kind='profile-view'").first<{ content_json: string }>())!.content_json) as Record<string, unknown>;
    const put = (headers: Record<string, string>, expectedRevision: number, content: unknown) => app.request(`${base}/sections/profile-view`,
      { method: "PUT", headers, body: JSON.stringify({ expectedRevision, content }) }, env);

    // the owner clears them; with nothing stored the collaborator cannot add them
    expect((await put(owner, await revisionNow(), { businessName: "Owner cafe" })).status).toBe(200);
    expect(await stored()).not.toHaveProperty("vodafoneCash");
    const added = await put(collaborator, await revisionNow(), { businessName: "Collab cafe", vodafoneCash: { number: "01099999999" }, orderCharges: { onsite: { taxPercent: 50 } } });
    expect(added.status).toBe(200);
    expect(await stored()).toMatchObject({ businessName: "Collab cafe" });
    expect(await stored()).not.toHaveProperty("vodafoneCash");
    expect(await stored()).not.toHaveProperty("orderCharges");

    // the owner sets them
    const set = await put(owner, await revisionNow(), { businessName: "Owner cafe", vodafoneCash: { number: "01012345678" }, orderCharges: { onsite: { taxPercent: 14 } } });
    expect(set.status).toBe(200);
    expect(await stored()).toMatchObject({ vodafoneCash: { number: "01012345678" }, orderCharges: { onsite: { taxPercent: 14 } } });

    // the collaborator's change or removal of them is dropped, the rest of the edit is kept
    const changed = await put(collaborator, await revisionNow(), { businessName: "Collab again", vodafoneCash: { number: "01099999999" }, orderCharges: { onsite: { taxPercent: 50 } } });
    expect(changed.status).toBe(200);
    expect(await stored()).toMatchObject({ businessName: "Collab again", vodafoneCash: { number: "01012345678" }, orderCharges: { onsite: { taxPercent: 14 } } });
    const removed = await put(collaborator, await revisionNow(), { businessName: "Collab third" });
    expect(removed.status).toBe(200);
    expect(await stored()).toMatchObject({ businessName: "Collab third", vodafoneCash: { number: "01012345678" }, orderCharges: { onsite: { taxPercent: 14 } } });

    // the owner can still change them
    const ownerChange = await put(owner, await revisionNow(), { businessName: "Owner again", vodafoneCash: { number: "01198765432" } });
    expect(ownerChange.status).toBe(200);
    expect(await stored()).toMatchObject({ vodafoneCash: { number: "01198765432" } });
    expect(await stored()).not.toHaveProperty("orderCharges");
  });
});
