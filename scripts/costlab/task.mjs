// One-off staging step (Phase 3 task 2, Dec 14): fills Test Café with every page feature (logo and cover share copies,
// services, reviews, social links, payments, branches with photos, item offers with every badge, bundles, order deals,
// Wi-Fi), through the app's own owner routes, then publishes the page. It runs the staging app code (release/staging)
// locally with wrangler dev on staging's own D1, R2 and KV, signed in as the café's real owner through the local
// test-auth headers. Nothing is deployed. Prints statuses and counts only, never a secret, email or subject.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(fileURLToPath(import.meta.url), "../../..");
const demo = resolve(root, "../demo-src");
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID, TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const BIZ = "biz-8da0aaf9-b085-4f81-9952-34d983817e5b", PAGE = "page-02e90fcb-55d4-48f7-a45e-8e3971f8f23e";
const PORT = 8799, BASE = `http://127.0.0.1:${PORT}`;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sh(cmd, args, { cwd = root, capture = false } = {}) {
  const run = spawnSync(cmd, args, { cwd, encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false" }, stdio: capture ? "pipe" : ["ignore", "ignore", "pipe"] });
  if (run.status !== 0) throw new Error(`${cmd} ${args.slice(0, 2).join(" ")} failed: ${(run.stderr ?? "").slice(-800)}`);
  return run.stdout ?? "";
}

async function d1(dbId, sql, params = []) {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/d1/database/${dbId}/query`, {
    method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, body: JSON.stringify({ sql, params }) });
  const body = await r.json();
  if (!body.success) throw new Error(`d1 query failed ${r.status}`);
  return body.result[0].results;
}

// ---- 1. staging app code, settings and owner identity ----
log("checking out the staging app code");
sh("git", ["fetch", "--depth=1", "origin", "release/staging"]);
sh("git", ["worktree", "add", "--detach", demo, "FETCH_HEAD"]);
sh("npm", ["ci", "--no-audit", "--no-fund"], { cwd: demo });
const settings = Object.fromEntries(sh("node", ["scripts/build-staging-hosted.mjs", "--resources"], { cwd: demo, capture: true })
  .split("\n").map((line) => line.match(/^(STAGING_[A-Z0-9_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]));
const D1_ID = settings.STAGING_D1_ID, KV_ID = settings.STAGING_KV_ID, SUB = settings.STAGING_WORKERS_SUBDOMAIN;
log("resources found:", Boolean(D1_ID), Boolean(KV_ID), Boolean(SUB));
const [owner] = await d1(D1_ID, `SELECT i.issuer, i.subject, i.verified_email AS email FROM owner_identities i JOIN owner_memberships m ON m.identity_id=i.id
  WHERE m.business_id=? AND m.active=1 AND m.membership_kind='owner' AND i.active=1 LIMIT 1`, [BIZ]);
if (!owner) throw new Error("no active owner for Test Café");
log("owner identity found: yes");

// ---- 2. local Worker on staging bindings ----
const seedDir = join(demo, ".wrangler/seed");
const { buildDemoPublic } = await import(pathToFileURL(join(demo, "scripts/build-demo-public.mjs")).href);
await buildDemoPublic({ outputRoot: join(seedDir, "public") });
const config = {
  name: "nextap-staging-seed-local", main: "../../workers/phase1-foundation/src/index.ts", compatibility_date: "2026-11-27",
  assets: { directory: "./public", binding: "ASSETS" },
  vars: { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", SITE_SCRIPT_BUNDLE: "true",
    CRON_SUBREQUEST_LIMIT: "10000", OWNER_ACCESS_ISSUER: owner.issuer, CLOUDFLARE_ACCESS_ISSUER: owner.issuer,
    PUBLIC_PROFILE_ORIGIN: `https://nextap-staging-staff.${SUB}.workers.dev` },
  d1_databases: [{ binding: "DB", database_name: "nextap-staging-app", database_id: D1_ID, remote: true }],
  r2_buckets: [{ binding: "PUBLIC_OUTPUT", bucket_name: "nextap-staging-app-public-output", remote: true },
    { binding: "PRIVATE_MEDIA", bucket_name: "nextap-staging-app-private-media", remote: true }],
  kv_namespaces: [{ binding: "LOOKUP_CACHE", id: KV_ID, remote: true }],
};
await mkdir(seedDir, { recursive: true });
await writeFile(join(seedDir, "wrangler.json"), JSON.stringify(config, null, 2));
const dev = spawn("npx", ["wrangler", "dev", "--config", join(seedDir, "wrangler.json"), "--port", String(PORT), "--ip", "127.0.0.1", "--show-interactive-dev-session=false"],
  { cwd: demo, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
let devLog = "";
dev.stdout.on("data", (d) => { devLog = (devLog + d).slice(-6000); });
dev.stderr.on("data", (d) => { devLog = (devLog + d).slice(-6000); });
let up = false;
for (let i = 0; i < 90 && !up; i++) { await sleep(2000); up = await fetch(`${BASE}/health`).then((r) => r.ok, () => false); }
if (!up) { console.log(devLog.replace(/[\w.+-]+@[\w.-]+/g, "<email>")); throw new Error("local Worker did not start"); }
log("local Worker on staging bindings: up");

// ---- helpers ----
const P = `/owner/businesses/${BIZ}/pages/${PAGE}`;
// The fence headers the owner app sends on every call (apps/owner/api.ts), with this business's current values.
const [fence] = await d1(D1_ID, `SELECT m.grant_revision AS g, s.grant_revision AS s, a.revision AS a,
  (SELECT max(revision) FROM owner_page_module_assignments WHERE page_id=?) AS m FROM owner_memberships m
  JOIN owner_identities i ON i.id=m.identity_id JOIN owner_service_settings s ON s.business_id=m.business_id
  JOIN owner_page_assignment_state a ON a.page_id=? WHERE m.business_id=? AND m.active=1 AND i.subject=? LIMIT 1`, [PAGE, PAGE, BIZ, owner.subject]);
const ownerHeaders = { "x-local-test-owner": owner.subject, "x-local-test-owner-email": owner.email,
  "x-owner-grant-revision": String(fence.g), "x-owner-service-revision": String(fence.s), "x-owner-assignment-revision": String(fence.a),
  "x-owner-module-revision": String(fence.m), "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": String(fence.m),
  "x-owner-schedule-page-publish-module-revision": String(fence.m), "x-owner-wifi-form-module-revision": String(fence.m) };
async function api(method, path, body, { form } = {}) {
  const init = { method, headers: { ...ownerHeaders } };
  if (form) init.body = form;
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers["content-type"] = "application/json"; }
  const r = await fetch(BASE + path, init);
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, json };
}
const errorOf = (res) => JSON.stringify({ error: res.json?.error, code: res.json?.code, details: res.json?.details ?? res.json?.missing ?? res.json?.issues }).slice(0, 300);
async function must(label, res, ok = [200, 201, 204]) {
  log(label, res.status, ok.includes(res.status) ? "" : errorOf(res));
  if (!ok.includes(res.status)) {
    await sleep(500);
    console.log(devLog.split("\n").filter((line) => /errorName|errorCode|Error|error/.test(line)).slice(-8).join("\n")
      .replace(/[\w.+-]+@[\w.-]+/g, "<email>").slice(0, 3000));
    throw new Error(`${label} failed`);
  }
  return res.json;
}

// ---- 3. photos: logo and cover with their share copies, services, branches, offers, sticker ----
const assets = join(demo, "workers/phase1-foundation/public/profile-assets/site/assets");
const own = resolve(root, "scripts/costlab");
const fileBlob = async (name) => new Blob([await readFile(name.startsWith("/") ? name : join(assets, name))], { type: name.endsWith(".jpg") ? "image/jpeg" : "image/avif" });
const photos = {};
async function upload(key, slot, file, companion, share) {
  const form = new FormData();
  form.append("slot", slot);
  form.append("photo", await fileBlob(file), "photo.avif");
  if (companion) form.append("companion", await fileBlob(companion), "companion.avif");
  if (share) form.append("share", await fileBlob(share), "share.jpg");
  const res = await api("POST", `${P}/media`, undefined, { form });
  if (res.status !== 201 && res.status !== 200) { log("photo", key, "failed", res.status, errorOf(res)); return; }
  photos[key] = { id: res.json.id, share: Boolean(res.json.shareAssetId), companion: Boolean(res.json.companionAssetId) };
}
await upload("logo", "logo", "logo-photo.avif", "logo-photo-view.avif", "logo-photo-share.jpg");
await upload("cover", "cover", "morning-bun-cover.avif", undefined, "morning-bun-cover-share.jpg");
for (const s of ["espresso-bar", "catering", "events"]) await upload(`service-${s}`, "service", `${s}-service.avif`);
for (const s of ["espresso-bar", "catering", "events"]) await upload(`branch-${s}`, "branch", `${s}-service.avif`);
for (const s of ["croissant", "pour-over", "iced-caramel", "morning-bun"]) await upload(`offer-${s}`, "offer", `${s}-offer.avif`);
await upload("sticker", "sticker", join(own, "sticker-112.avif"));
log("photos stored:", Object.keys(photos).length, "of 15; logo share/large:", photos.logo?.share, photos.logo?.companion, "cover share:", photos.cover?.share);
const img = (key, alt = "") => photos[key] ? { src: "", alt, mediaAssetId: photos[key].id, mediaContentType: "image/avif" } : undefined;

// ---- 4. offers (schedules of kind offer, live for 30 days) ----
const existing = (await must("list schedules", await api("GET", `${P}/schedules`))).schedules ?? [];
log("schedules before:", existing.length);
const tt = (en, ar) => ({ en, ar });
const startsAtUtc = new Date(Date.now() - 60_000).toISOString(), endsAtUtc = new Date(Date.now() + 30 * 86400_000).toISOString();
const offers = [
  { id: "offer-cappuccino", draft: { productIds: ["cappuccino"], discount: { type: "percent", value: 20 }, badge: "discount" } },
  { id: "offer-spanish-latte", draft: { productIds: ["spanish-latte"], discount: { type: "fixed", value: 1000 }, badge: "bestseller" } },
  { id: "offer-croissant", draft: { productIds: ["croissant"], discount: { type: "fixed", value: 1000 }, badge: "hot", imageAssetId: photos["offer-croissant"]?.id } },
  { id: "offer-mango", draft: { productIds: ["mango-smoothie"], discount: { type: "percent", value: 15 }, badge: "new" } },
  { id: "offer-muffin", draft: { productIds: ["chocolate-muffin"], discount: { type: "percent", value: 25 }, badge: "limited", stickerText: tt("TODAY ONLY", "اليوم فقط") } },
  { id: "offer-breakfast", draft: { productIds: ["egg-sandwich"], discount: { type: "price", value: 7500 }, priceMinorBefore: 9500, badge: "combo",
    title: "Breakfast deal", description: "Egg and cheese sandwich on brioche, every morning until noon.", imageAssetId: photos["offer-morning-bun"]?.id,
    details: { tags: [tt("Morning only", "الصبح بس")], facts: [{ label: tt("Serves", "يكفي"), value: tt("1 person", "شخص واحد") }],
      includes: [tt("Egg and cheese sandwich", "ساندويتش بيض وجبنة"), tt("Side salad", "سلطة")] },
    options: [{ id: "bread", title: tt("Bread", "العيش"), selection: "single", required: true, defaultValue: "Brioche",
      values: [{ label: tt("Brioche", "بريوش") }, { label: tt("Croissant", "كرواسون"), priceMinorDelta: 1500 }] }] } },
  { id: "offer-pour-over", draft: { productIds: ["v60-pour-over"], discount: { type: "price", value: 15000 }, priceMinorBefore: 18000, badge: "family",
    title: "Pour over for two", description: "A V60 brewed for two, with today's single origin.", imageAssetId: photos["offer-pour-over"]?.id,
    details: { facts: [{ label: tt("Serves", "يكفي"), value: tt("2 people", "شخصين") }] } } },
  { id: "offer-cooler", draft: { productIds: ["iced-latte"], discount: { type: "price", value: 6000 }, priceMinorBefore: 7500, badge: "sticker",
    title: "Afternoon cooler", description: "Iced latte at a lower price every afternoon.", imageAssetId: photos["offer-iced-caramel"]?.id,
    ...(photos.sticker ? { stickerAssetId: photos.sticker.id } : { stickerText: tt("COOL", "ساقع") }) } },
];
let livePublished = 0;
for (const offer of offers) {
  const draft = Object.fromEntries(Object.entries(offer.draft).filter(([, value]) => value !== undefined));
  const prior = existing.find((s) => s.id === offer.id);
  const saved = await api("PUT", `${P}/schedules/${offer.id}`, { kind: "offer", expectedRevision: prior?.revision ?? 0, expectedGeneration: prior?.generation ?? 0,
    timezone: "Africa/Cairo", allDay: false, startsAtUtc, endsAtUtc, draft, idempotencyKey: randomUUID() });
  if (saved.status !== 200) { log("save offer", offer.id, saved.status, errorOf(saved)); continue; }
  const s = saved.json.schedule ?? saved.json;
  const pub = await api("POST", `${P}/schedules/${offer.id}/publish`, { expectedRevision: s.revision, expectedGeneration: s.generation,
    operationId: randomUUID(), idempotencyKey: randomUUID() });
  if (pub.status !== 200) { log("publish offer", offer.id, pub.status, errorOf(pub)); continue; }
  livePublished++;
}
log("offers published:", livePublished, "of", offers.length);

// ---- 5. every page section ----
const pageDraft = async () => (await must("read page draft", await api("GET", `${P}/draft`)));
const [row] = await d1(D1_ID, "SELECT content_json FROM page_sections WHERE page_id=? AND section_kind='profile-view'", [PAGE]);
const profile = JSON.parse(row.content_json);
const branchPhoto = (key) => img(key) ? { image: img(key) } : {};
const next = {
  ...profile,
  ...(img("logo", "Test Café logo") ? { logo: img("logo", "Test Café logo") } : {}),
  ...(img("cover", "Test Café") ? { cover: img("cover", "Test Café") } : {}),
  rating: "4.8",
  contact: { ...profile.contact },
  actions: { ...profile.actions, reviews: "https://www.google.com/search?q=Test+Cafe+Zamalek+reviews" },
  update: { label: "TODAY'S UPDATE", age: "NOW", message: "Fresh croissants are out at 8:00 AM. Buy one coffee, get one free all day." },
  services: [
    { id: "coffee-bar", title: "Coffee bar", description: "Espresso, pour over and cold brew, made to order.", points: ["Espresso and pour over", "Plant-based milk", "Made to order"], price: "45.00 EGP", image: img("service-espresso-bar") },
    { id: "catering", title: "Catering", description: "Coffee and pastry service for your office or event.", points: ["Barista on site", "Pastries from our oven", "Up to 50 guests"], price: "2500.00 EGP", image: img("service-catering") },
    { id: "events", title: "Private events", description: "Book our back room for a small gathering.", points: ["Seats up to 20", "Coffee and pastry package", "Book a day ahead"], price: "1200.00 EGP", image: img("service-events") },
  ].map((s) => (s.image ? s : { ...s, image: { src: "/profile-assets/site/assets/espresso-bar-service.avif", alt: "" } })),
  testimonials: [
    { quote: "Best cappuccino in Zamalek, and the croissants sell out fast.", author: "NOUR A.", rating: "5.0", note: "Regular since 2024" },
    { quote: "Ordered from my table and got paged when it was ready. Easy.", author: "KARIM S.", rating: "4.5", note: "Visited last week" },
    { quote: "Quiet in the morning, friendly team, very good coffee.", author: "SARA M.", rating: "5.0", note: "Works nearby" },
  ],
  socialLinks: [
    { label: "Instagram", href: "https://www.instagram.com/testcafe.nextap/", icon: "/profile-assets/site/assets/icon-instagram.svg", handle: "@testcafe.nextap" },
    { label: "TikTok", href: "https://www.tiktok.com/@testcafe.nextap", icon: "/profile-assets/site/assets/icon-tiktok.svg", handle: "@testcafe.nextap" },
    { label: "Facebook", href: "https://www.facebook.com/testcafe.nextap", icon: "/profile-assets/site/assets/icon-facebook.svg", handle: "Test Café" },
  ],
  payments: [{ src: "/profile-assets/site/assets/icon-instapay.svg", alt: "InstaPay" }, { src: "/profile-assets/site/assets/icon-vodafone.svg", alt: "Vodafone Cash" }],
  vodafoneCash: { number: "01000000000" },
  branches: [
    { name: "Zamalek", address: "26 July Street, Zamalek", directionsHref: "https://maps.google.com/?q=26+July+Street+Zamalek+Cairo", ...branchPhoto("branch-espresso-bar") },
    { name: "Maadi", address: "Road 9, Maadi", directionsHref: "https://maps.google.com/?q=Road+9+Maadi+Cairo", tapTo: "link", linkHref: "https://www.instagram.com/testcafe.nextap/", ...branchPhoto("branch-catering") },
    { name: "New Cairo", address: "90th Street, New Cairo", directionsHref: "https://maps.google.com/?q=90th+Street+New+Cairo", ...branchPhoto("branch-events") },
  ],
  faqs: [...(profile.faqs ?? []).slice(0, 3),
    { question: "How can I pay?", answer: "Cash, card, InstaPay or Vodafone Cash." },
    { question: "Is there Wi-Fi?", answer: "Yes. Tap the Wi-Fi button at the top of this page." }],
  orderDeals: [
    { id: "free-delivery", kind: "free_delivery", on: true, minSubtotalMinor: 15000 },
    { id: "espresso-b1g1", kind: "buy_get", on: true, productIds: ["espresso"], buy: 1, get: 1 },
    { id: "pastry-b2g1", kind: "buy_get", on: true, productIds: ["croissant", "chocolate-muffin"], buy: 2, get: 1 },
  ],
  sectionOrder: ["add-contact", "update", "contact-actions", "services", "top-picks", "reviews", "about", "gallery", "social-links", "opening-hours", "branches", "faq", "payment-options", "wifi"],
  hiddenSections: [],
};
await must("save every section", await api("PUT", `${P}/sections/profile-view`, { expectedRevision: (await pageDraft()).draftRevision, content: next }));

// ---- 6. Wi-Fi network and Wi-Fi form ----
const wifi = await api("PUT", `${P}/wifi-network`, { expectedRevision: (await pageDraft()).draftRevision, ssid: "TestCafe-Guest", password: "coffee2026" });
log("wifi network", wifi.status, wifi.status === 200 ? "" : errorOf(wifi));
const form = await api("GET", `${P}/wifi-form`);
const formRevision = form.json?.revision ?? form.json?.form?.revision ?? 0;
const wifiForm = await api("PUT", `${P}/wifi-form`, { expectedRevision: formRevision, enabled: true, retentionDays: 7,
  fields: [{ name: "name", type: "text", required: true, label: "Your name" }, { name: "phone", type: "phone", required: false, label: "Phone number" }] });
log("wifi form", form.status, wifiForm.status, wifiForm.status === 200 ? "" : errorOf(wifiForm));

// ---- 7. publish the page ----
const draft = await pageDraft();
const pub = await api("POST", `${P}/publish`, { expectedDraftRevision: draft.draftRevision, operationId: randomUUID(), idempotencyKey: randomUUID() });
log("publish page", pub.status, pub.status === 200 ? "" : errorOf(pub));
try { process.kill(-dev.pid, "SIGTERM"); } catch { dev.kill("SIGKILL"); }
const [counts] = await d1(D1_ID, `SELECT (SELECT count(*) FROM page_schedules WHERE page_id=? AND schedule_kind='offer' AND state='active') AS liveOffers,
  (SELECT count(*) FROM page_publications WHERE page_id=?) AS pagePublications`, [PAGE, PAGE]);
log("in staging:", JSON.stringify(counts));
process.exit(pub.status === 200 ? 0 : 1);
