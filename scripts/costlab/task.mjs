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
// ---- one-off: give the Afternoon cooler offer a real sticker (it had a test sticker cut from the logo photo) ----
const own = resolve(root, "scripts/costlab");
const form = new FormData();
form.append("slot", "sticker");
form.append("photo", new Blob([await readFile(join(own, "sticker-ice.avif"))], { type: "image/avif" }), "photo.avif");
const stickerUp = await must("upload sticker", await api("POST", `${P}/media`, undefined, { form }), [200, 201]);
const list = (await must("list schedules", await api("GET", `${P}/schedules`))).schedules ?? [];
const prior = list.find((s) => s.id === "offer-cooler");
const draft = { productIds: ["iced-latte"], discount: { type: "price", value: 6000 }, priceMinorBefore: 7500, badge: "sticker",
  title: "Afternoon cooler", description: "Iced latte at a lower price every afternoon.",
  imageAssetId: "original_biz-8da0aaf9-b085-4f81-9952-34d983817e5b_page-02e90fcb-55d4-48f7-a45e-8e3971f8f23e_35ed379f23e2b48416146a4d83d1bf08a1cb9c77bde6e786c5d7180008e906d5",
  stickerAssetId: stickerUp.id };
const startsAtUtc = new Date(Date.now() - 60_000).toISOString(), endsAtUtc = new Date(Date.now() + 30 * 86400_000).toISOString();
const saved = await must("save cooler", await api("PUT", `${P}/schedules/offer-cooler`, { kind: "offer", expectedRevision: prior?.revision ?? 0,
  expectedGeneration: prior?.generation ?? 0, timezone: "Africa/Cairo", allDay: false, startsAtUtc, endsAtUtc, draft, idempotencyKey: randomUUID() }));
const s = saved.schedule ?? saved;
await must("publish cooler", await api("POST", `${P}/schedules/offer-cooler/publish`, { expectedRevision: s.revision, expectedGeneration: s.generation,
  operationId: randomUUID(), idempotencyKey: randomUUID() }));
const pd = await must("read page draft", await api("GET", `${P}/draft`));
await must("publish page", await api("POST", `${P}/publish`, { expectedDraftRevision: pd.draftRevision, operationId: randomUUID(), idempotencyKey: randomUUID() }));
try { process.kill(-dev.pid, "SIGTERM"); } catch { dev.kill("SIGKILL"); }
