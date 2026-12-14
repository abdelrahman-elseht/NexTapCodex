// One-off staging step (Phase 3 task 2, Dec 14): attaches the menu photos to Test Café through the app's own owner routes,
// with the fix branch's code (photo ids up to 512 characters), then publishes the menu and the page.
// It runs the staging app code (demo branch) locally with wrangler dev on staging's own D1, R2 and KV (remote bindings),
// signed in as the café's real owner through the local test-auth headers (issuer and subject read from staging's
// owner_identities, so writes are recorded as that owner). Nothing is deployed; the hosted Workers are untouched.
// Prints statuses and counts only, never a secret, email or subject.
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
sh("git", ["fetch", "--depth=1", "origin", "claude/project-thread-jg4nz5"]);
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

// ---- 3. photos ----
const assets = join(demo, "workers/phase1-foundation/public/profile-assets/site/assets");
const fileBlob = async (name) => new Blob([await readFile(join(assets, name))], { type: name.endsWith(".jpg") ? "image/jpeg" : "image/avif" });
const photos = {};
let photoFallbacks = 0;
async function upload(key, slot, file, companion, share) {
  const form = new FormData();
  form.append("slot", slot);
  form.append("photo", await fileBlob(file), file);
  if (companion) form.append("companion", await fileBlob(companion), companion);
  if (share) form.append("share", await fileBlob(share), share);
  let res = await api("POST", `${P}/media`, undefined, { form });
  if (res.status !== 201) {
    const first = errorOf(res);
    photoFallbacks++;
    const r = await fetch(BASE + `${P}/media`, { method: "POST", headers: { ...ownerHeaders, "content-type": "image/avif" }, body: await readFile(join(assets, file)) });
    res = { status: r.status, json: await r.json().catch(() => null) };
    if (res.status !== 201) { log("photo", key, "failed", first, errorOf(res)); return; }
  }
  photos[key] = { id: res.json.id, type: res.json.contentType };
}
const productPhotos = { cappuccino: "latte-art", espresso: "espresso-bar", "spanish-latte": "flat-white", "iced-latte": "iced-caramel",
  "mango-smoothie": "pistachio-cloud", "v60-pour-over": "pour-over", croissant: "croissant", "chocolate-muffin": "morning-bun", "egg-sandwich": "focaccia" };
for (const [key, base] of Object.entries(productPhotos)) await upload(key, "catalog", `${base}-card.avif`, `${base}-window.avif`);
log("photos stored:", Object.keys(photos).length, "of", Object.keys(productPhotos).length, "fallback uploads:", photoFallbacks,
  "longest id:", Math.max(...Object.values(photos).map((p) => p.id.length)));

// ---- 4. menu ----
const t = (en, ar) => ({ en, ar });
const v = (en, ar, delta = 0) => (delta ? { label: t(en, ar), priceMinorDelta: delta * 100 } : { label: t(en, ar) });
const size = { id: "size", title: t("Size", "الحجم"), selection: "single", required: true, defaultValue: "Medium",
  values: [v("Small", "صغير"), v("Medium", "وسط", 10), v("Large", "كبير", 20)] };
const milk = { id: "milk", title: t("Milk", "اللبن"), selection: "single", required: true, defaultValue: "Full cream",
  values: [v("Full cream", "كامل الدسم"), v("Skimmed", "خالي الدسم"), v("Oat milk", "لبن الشوفان", 20), v("Almond milk", "لبن اللوز", 20)] };
const temperature = { id: "temperature", title: t("Temperature", "الحرارة"), selection: "single", required: true, defaultValue: "Hot",
  values: [v("Hot", "ساخن"), v("Iced", "مثلج", 5)] };
const extras = { id: "extras", title: t("Extras", "إضافات"), selection: "multi", max: 3, required: false,
  values: [v("Extra shot", "شوت إضافي", 15), v("Vanilla syrup", "سيروب فانيليا", 10), v("Caramel syrup", "سيروب كراميل", 10), v("Whipped cream", "كريمة", 10)] };
const sugar = { id: "sugar", title: t("Sugar", "السكر"), selection: "single", required: false, defaultValue: "Medium sugar",
  values: [v("No sugar", "بدون سكر"), v("Light sugar", "سكر خفيف"), v("Medium sugar", "سكر مظبوط"), v("Extra sugar", "سكر زيادة")] };
const ice = { id: "ice", title: t("Ice", "الثلج"), selection: "single", required: false, defaultValue: "Normal ice",
  values: [v("Less ice", "ثلج قليل"), v("Normal ice", "ثلج عادي"), v("Extra ice", "ثلج زيادة")] };
const warm = { id: "warm", title: t("Warm it up", "تسخين"), selection: "single", required: false, defaultValue: "As is",
  values: [v("As is", "كما هو"), v("Warmed", "مسخن")] };
const bread = { id: "bread", title: t("Bread", "العيش"), selection: "single", required: true, defaultValue: "Brioche",
  values: [v("Brioche", "بريوش"), v("Croissant", "كرواسون", 15), v("Multigrain", "حبوب كاملة", 10)] };
const addOns = { id: "add-ons", title: t("Add-ons", "إضافات"), selection: "multi", max: 3, required: false,
  values: [v("Turkey", "تيركي", 25), v("Avocado", "أفوكادو", 30), v("Extra cheese", "جبنة زيادة", 15)] };
const icedChoice = { ...temperature, values: [v("Hot", "ساخن"), { ...v("Iced", "مثلج", 5), ...(photos["iced-latte"] ? { imageAssetId: photos["iced-latte"].id } : {}) }] };
const cat = { hot: "hot-coffee", cold: "cold-drinks", pastry: "pastries", breakfast: "breakfast" };
const categories = [{ id: cat.hot, title: t("Hot coffee", "قهوة ساخنة") }, { id: cat.cold, title: t("Cold drinks", "مشروبات باردة") },
  { id: cat.pastry, title: t("Pastries", "مخبوزات") }, { id: cat.breakfast, title: t("Breakfast", "فطار") }];
const tag = (en, ar) => ({ tags: [t(en, ar)] });
const item = (id, en, ar, price, category, description, options, details) => ({ id, productCode: id, title: t(en, ar), description,
  options, priceMinor: price * 100, visible: true, priceVisible: true, categoryIds: [category],
  imageAssetId: photos[id]?.id ?? null, ...(details ? { details } : {}) });
const products = [
  item("cappuccino", "Cappuccino", "كابتشينو", 65, cat.hot, t("Double espresso with silky steamed milk and thick foam.", "دبل إسبريسو مع لبن مبخر وفوم كثيف."), [size, milk, icedChoice, extras, sugar], tag("Best seller", "الأكثر طلبا")),
  item("espresso", "Espresso", "إسبريسو", 45, cat.hot, t("A short, rich shot from our house blend.", "شوت قصير وغني من خلطتنا."), [{ ...size, values: [v("Single", "سينجل"), v("Double", "دبل", 15)], defaultValue: "Single" }, sugar]),
  item("spanish-latte", "Spanish latte", "سبانيش لاتيه", 80, cat.hot, t("Espresso, milk and sweetened condensed milk.", "إسبريسو ولبن ولبن مكثف محلى."), [size, milk, temperature, extras], tag("New", "جديد")),
  item("v60-pour-over", "V60 pour over", "في 60", 90, cat.hot, t("Single-origin beans brewed by hand, ask for today's origin.", "بن من مصدر واحد محضر يدويا."), [sugar]),
  item("iced-latte", "Iced latte", "آيس لاتيه", 75, cat.cold, t("Espresso over cold milk and ice.", "إسبريسو على لبن بارد وثلج."), [size, milk, ice, extras, sugar]),
  item("mango-smoothie", "Mango smoothie", "سموزي مانجا", 70, cat.cold, t("Fresh mango blended with yogurt and ice.", "مانجا فريش مع زبادي وثلج."), [{ ...size, values: [v("Regular", "عادي"), v("Large", "كبير", 20)], defaultValue: "Regular" }, ice]),
  item("croissant", "Butter croissant", "كرواسون زبدة", 45, cat.pastry, t("Flaky, all-butter croissant baked every morning.", "كرواسون زبدة طازة كل صباح."), [warm], tag("Fresh today", "طازة النهارده")),
  item("chocolate-muffin", "Chocolate muffin", "مافن شوكولاتة", 55, cat.pastry, t("Dark chocolate muffin with a soft centre.", "مافن شوكولاتة غامقة بقلب طري."), [warm]),
  item("egg-sandwich", "Egg and cheese sandwich", "ساندويتش بيض وجبنة", 95, cat.breakfast, t("Soft scrambled eggs and cheddar, served warm.", "بيض مخفوق وشيدر، يقدم سخن."), [bread, addOns]),
];
const catalogRevision = async () => (await d1(D1_ID, "SELECT revision FROM page_catalogs WHERE page_id=?", [PAGE]))[0]?.revision;
const before = await catalogRevision();
log("menu draft revision found:", Number.isInteger(before));
const saved = await must("save menu", await api("PUT", `${P}/catalog`, { expectedRevision: before, categories, products }));
const menu = await must("read saved menu", await api("GET", `${P}/catalog`));
log("menu:", menu.categories.length, "categories,", menu.products.length, "items,", menu.products.filter((p) => p.imageAssetId).length, "with photos,",
  menu.products.reduce((n, p) => n + p.options.length, 0), "option groups");
await must("publish menu", await api("POST", `${P}/catalog/publish`, { expectedRevision: await catalogRevision() }));
void saved;


// ---- 5. publish the page ----
const draft = await must("read page draft", await api("GET", `${P}/draft`));
const pub = await api("POST", `${P}/publish`, { expectedDraftRevision: draft.draftRevision, operationId: randomUUID(), idempotencyKey: randomUUID() });
log("publish page", pub.status, pub.status === 200 ? "" : errorOf(pub));
try { process.kill(-dev.pid, "SIGTERM"); } catch { dev.kill("SIGKILL"); }
const [counts] = await d1(D1_ID, `SELECT (SELECT published_revision FROM page_catalogs WHERE page_id=?) AS catalogPublished,
  (SELECT count(*) FROM page_publications WHERE page_id=?) AS pagePublications`, [PAGE, PAGE]);
log("in staging:", JSON.stringify(counts));
process.exit(0);
