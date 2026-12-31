// Makes the load test's copy and seeds it: the wrangler configs (built from the repository's own rate limits and order book
// binding), D1 in eastern Europe with the real migrations, the sink, and the staff and owner Workers placed next to it, or
// the same code under `wrangler dev` on this machine. Every resource is nextap-loadtest*.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { openSync } from "node:fs";
import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { pagerKeyPair } from "../local-pager-keys.mjs";
import { account, api, hide, jsonOut, log, redact, wrangler, wranglerBin } from "./cloudflare.mjs";
import { buildDemoPublic } from "../build-demo-public.mjs";
import { APP_ASSET_HEADERS, WORKER_FIRST, copyNoClash } from "../build-demo-hosted.mjs";
import { guardName, NAMES, outDir, root, stateFile } from "./config.mjs";
import { derive, runSecret } from "./spread.mjs";
import { batches, buildWorld } from "./world.mjs";

const EEUR_PLACEMENT = "aws:eu-central-1";   // as scripts/build-demo-hosted.mjs places the Workers next to an EEUR database
// nothing from a local run leaves this machine: no metrics, no lookup of Cloudflare's request metadata
const LOCAL_ENV = { WRANGLER_SEND_METRICS: "false", CLOUDFLARE_CF_FETCH_ENABLED: "false", CI: "true" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const secret = () => randomBytes(24).toString("base64url");

/** The order path's limits exactly as wrangler.jsonc has them, under this copy's own namespace ids. */
async function rateLimits() {
  const text = await readFile(join(root, "wrangler.jsonc"), "utf8");
  const found = [...text.matchAll(/"name": "(PAGER_\w+)", "namespace_id": "\d+", "simple": \{ "limit": (\d+), "period": (\d+) \}/g)];
  if (found.length < 6) throw new Error("loadtest: the rate limits in wrangler.jsonc could not be read");
  return found.map(([, name, limit, period], i) => ({ name, namespace_id: String(7301 + i), simple: { limit: Number(limit), period: Number(period) } }));
}
const compatibilityDate = async () => /"compatibility_date":\s*"([\d-]+)"/.exec(await readFile(join(root, "wrangler.jsonc"), "utf8"))[1];

async function writeConfig(dir, config) {
  guardName(config.name);
  for (const db of config.d1_databases ?? []) guardName(db.database_name);
  for (const binding of config.durable_objects?.bindings ?? []) if (binding.script_name) guardName(binding.script_name);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "wrangler.json"), JSON.stringify(config, null, 2));
  return join(dir, "wrangler.json");
}
const rel = (dir, path) => relative(dir, join(root, path)).split("\\").join("/");

/** The built owner app and the public files in the Worker's asset folder, as scripts/build-staging-hosted.mjs does it, so the
 * real cashier page, its service worker and its live connection are on the same origin as the cashier routes. */
async function appAssets(dir) {
  log("building the owner app");
  const build = spawnSync(process.execPath, [join(root, "node_modules/vite/bin/vite.js"), "build", "--config", "apps/owner/vite.config.ts"], { cwd: root, encoding: "utf8" });
  if (build.status !== 0) throw new Error(`loadtest: the owner app did not build:\n${build.stderr?.slice(-2000)}`);
  const out = join(dir, "public");
  await rm(out, { recursive: true, force: true });
  await buildDemoPublic({ outputRoot: out });
  await copyNoClash(join(root, "dist/apps/owner"), out);
  await appendFile(join(out, "_headers"), APP_ASSET_HEADERS);
  return { assets: { directory: "./public", binding: "ASSETS", not_found_handling: "single-page-application", run_worker_first: WORKER_FIRST } };
}

async function appConfig(app, { dir, name, dbId, local, assets }) {
  return {
    ...(assets ? await appAssets(dir) : {}),
    name, main: rel(dir, "scripts/loadtest/lab-entry.ts"), compatibility_date: await compatibilityDate(),
    compatibility_flags: ["global_fetch_strictly_public", "nodejs_als"], workers_dev: true, preview_urls: false, observability: { enabled: false },
    ...(local ? {} : { placement: { region: EEUR_PLACEMENT } }),
    vars: { APP_ENV: "staging", HOSTED_APP: app, LOCAL_TEST_AUTH: "false", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", CRON_SUBREQUEST_LIMIT: "10000" },
    d1_databases: [{ binding: "DB", database_name: NAMES.db, database_id: dbId, migrations_dir: rel(dir, "infra/cloudflare/d1/migrations") }],
    ratelimits: await rateLimits(),
    durable_objects: { bindings: [{ name: "ORDER_BOOK", class_name: "OrderBookObject", ...(app === "owner" && !local ? { script_name: NAMES.staff } : {}) }] },
    ...(app === "staff" || local ? { migrations: [{ tag: "order-book-v1", new_sqlite_classes: ["OrderBookObject"] }] } : {}),
  };
}
const sinkConfig = async (dir) => ({ name: NAMES.sink, main: rel(dir, "scripts/loadtest/sink/index.mjs"), compatibility_date: await compatibilityDate(),
  workers_dev: true, preview_urls: false, observability: { enabled: false },
  durable_objects: { bindings: [{ name: "INBOX", class_name: "Inbox" }] }, migrations: [{ tag: "v1", new_sqlite_classes: ["Inbox"] }] });

/** What a driver must know besides the addresses: the same on every machine of a run. */
function shared(s, sinkOrigin, secretOfRun) {
  const sinkKey = derive(secretOfRun, "sink").toString("base64url"), labKey = derive(secretOfRun, "lab").toString("base64url");
  const world = buildWorld(s.cafes, `${sinkOrigin}/push/${sinkKey}`, { pages: s.pages, lateMinutes: s.pageLateMin, drivers: s.drivers, secret: secretOfRun });
  return { sinkKey, labKey, world };
}

async function secrets() {
  const vapid = await pagerKeyPair();
  return { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: "mailto:loadtest@example.invalid",
    LOYALTY_PHONE_KEY: secret() + secret() };
}

async function saveState(state) {
  await writeFile(stateFile, JSON.stringify(state), { mode: 0o600 });
}

// ---- on this machine ----
export async function setupLocal(s) {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const app = s.appPort, sink = s.sinkPort, secretOfRun = runSecret();
  const sinkOrigin = `http://127.0.0.1:${sink}`, appOrigin = `http://127.0.0.1:${app}`;
  const { sinkKey, labKey, world } = shared(s, sinkOrigin, secretOfRun);
  // LOADTEST_THROW only ever on this machine
  const keys = { ...await secrets(), LOADTEST_KEY: labKey, ...(s.fakeThrow ? { LOADTEST_THROW: s.fakeThrow } : {}) };
  const appDir = join(outDir, "app"), sinkDir = join(outDir, "sink"), store = join(outDir, "store");
  const appCfg = await writeConfig(appDir, await appConfig("owner", { dir: appDir, name: NAMES.owner, dbId: "local-loadtest", local: true, assets: s.pages > 0 }));
  const sinkCfg = await writeConfig(sinkDir, await sinkConfig(sinkDir));
  const vars = (entries) => Object.entries(entries).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
  await writeFile(join(appDir, ".dev.vars"), vars(keys), { mode: 0o600 });
  await writeFile(join(sinkDir, ".dev.vars"), vars({ SINK_KEY: sinkKey }), { mode: 0o600 });
  wrangler(["d1", "migrations", "apply", NAMES.db, "--config", appCfg, "--local", "--persist-to", store]);
  for (const [i, batch] of batches(world.statements).entries()) {
    const file = join(outDir, `seed-${i}.sql`);
    await writeFile(file, batch);
    wrangler(["d1", "execute", NAMES.db, "--config", appCfg, "--local", "--persist-to", store, "--yes", "--file", file]);
    await rm(file);
  }
  log(`seeded ${s.cafes} cafes, ${world.rows} rows inserted`);
  const children = [];
  const start = (name, config, port, persist) => {
    const out = openSync(join(outDir, `${name}.log`), "w");
    children.push(spawn(process.execPath, [wranglerBin, "dev", "--config", config, "--ip", "127.0.0.1", "--port", String(port), "--inspector-port", String(port + 1000),
      "--persist-to", persist], { cwd: outDir, stdio: ["ignore", out, out], detached: process.platform !== "win32", env: { ...process.env, ...LOCAL_ENV } }));
  };
  const stop = () => { for (const child of children) try { if (process.platform === "win32") child.kill(); else process.kill(-child.pid, "SIGTERM"); } catch { /* gone */ } };
  try {
    start("sink", sinkCfg, sink, join(outDir, "sink-store"));
    start("app", appCfg, app, store);
    const state = { mode: "local", staffOrigin: appOrigin, ownerOrigin: appOrigin, sinkOrigin, sinkKey, labKey: keys.LOADTEST_KEY, cafes: world.cafes, menu: world.menu,
      seed: { cafes: s.cafes, rows: world.rows } };
    await ready(state, 60);
    await saveState(state);
    return { state, stop, secret: secretOfRun };
  } catch (error) { stop(); throw error; }
}

/** All three ends answer as this copy does (a new workers.dev name takes a while everywhere). */
async function ready(state, tries) {
  const cafe = state.cafes[0];
  const checks = {
    sink: () => fetch(`${state.sinkOrigin}/up/${state.sinkKey}/0`).then((r) => r.status === 200),
    guest: () => fetch(`${state.staffOrigin}/api/pager/${cafe.slug}`, { method: "POST", body: "{}", headers: { "content-type": "application/json" } }).then((r) => r.status === 400),
    cashier: () => fetch(`${state.ownerOrigin}/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}/counter/state`,
      { headers: { cookie: `__Host-nextap_owner_session=${cafe.session}; nextap_counter=${cafe.counter}` } }).then(async (r) => r.status === 200 && Boolean((await r.json()).signedIn)),
  };
  for (const [name, check] of Object.entries(checks)) {
    let ok = false;
    for (let i = 0; i < tries && !ok; i++) { ok = await check().catch(() => false); if (!ok) await sleep(2000); }
    if (!ok) throw new Error(`loadtest: the ${name} end did not come up`);
  }
}

// ---- a driver process of its own ----
/** The run that local.mjs has up, as one of its drivers sees it. */
export async function localState(s) {
  const app = `http://127.0.0.1:${s.appPort}`, sinkOrigin = `http://127.0.0.1:${s.sinkPort}`;
  const { sinkKey, labKey, world } = shared(s, sinkOrigin, runSecret());
  return { mode: "local", staffOrigin: app, ownerOrigin: app, sinkOrigin, sinkKey, labKey, cafes: world.cafes, menu: world.menu };
}

// ---- on Cloudflare ----
async function addresses() {
  const sub = (await api(`/accounts/${account()}/workers/subdomain`)).body?.result?.subdomain;
  if (!sub) throw new Error("no workers.dev subdomain on the account");
  hide(sub); hide(account());
  return { sub, origin: (name) => `https://${guardName(name)}.${sub}.workers.dev` };
}

/** The copy the setup made, as a driver on another machine finds it: nothing was sent to it. */
export async function hostedState(s) {
  if (!account() || !process.env.CLOUDFLARE_API_TOKEN) throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are needed");
  await mkdir(outDir, { recursive: true });
  const { sub, origin } = await addresses();
  const { sinkKey, labKey, world } = shared(s, origin(NAMES.sink), runSecret());
  redact(sinkKey); redact(labKey);
  const state = { mode: "hosted", staffOrigin: origin(NAMES.staff), ownerOrigin: origin(NAMES.owner), sinkOrigin: origin(NAMES.sink), sinkKey, labKey, cafes: world.cafes, menu: world.menu, sub };
  await ready(state, 30);
  return state;
}


export async function setupHosted(s) {
  if (!account() || !process.env.CLOUDFLARE_API_TOKEN) throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are needed");
  await mkdir(outDir, { recursive: true });
  const { sub, origin } = await addresses();
  const { sinkKey, labKey, world } = shared(s, origin(NAMES.sink), runSecret());
  const keys = { ...await secrets(), LOADTEST_KEY: labKey };
  wrangler(["d1", "create", guardName(NAMES.db), "--location", "eeur"]);
  const db = jsonOut(wrangler(["d1", "list", "--json"])).find((one) => one.name === NAMES.db);
  const dbId = db?.uuid ?? db?.id;
  if (!dbId) throw new Error("loadtest: the database was not found after creating it");
  const dirs = { sink: join(outDir, "sink"), staff: join(outDir, "staff"), owner: join(outDir, "owner") };
  const configs = { sink: await writeConfig(dirs.sink, await sinkConfig(dirs.sink)),
    staff: await writeConfig(dirs.staff, await appConfig("staff", { dir: dirs.staff, name: NAMES.staff, dbId })),
    owner: await writeConfig(dirs.owner, await appConfig("owner", { dir: dirs.owner, name: NAMES.owner, dbId, assets: s.pages > 0 })) };
  wrangler(["d1", "migrations", "apply", NAMES.db, "--config", configs.staff, "--remote"]);
  let written = 0;
  for (const batch of batches(world.statements, 90_000)) {
    const answer = await api(`/accounts/${account()}/d1/database/${dbId}/query`, { method: "POST", body: JSON.stringify({ sql: batch }) });
    if (answer.status !== 200 || !answer.body.success) throw new Error(`loadtest: seeding failed: ${JSON.stringify(answer.body.errors).slice(0, 400)}`);
    written += answer.body.result.reduce((sum, one) => sum + (one.meta?.rows_written ?? 0), 0);
  }
  log(`seeded ${s.cafes} cafes: ${world.rows} rows inserted, ${written} rows written`);
  // the staff Worker first after the sink: the owner Worker binds its order book class
  for (const app of ["sink", "staff", "owner"]) {
    wrangler(["deploy", "--config", configs[app]], { cwd: dirs[app] });
    const file = join(dirs[app], "secrets.json");
    await writeFile(file, JSON.stringify(app === "sink" ? { SINK_KEY: sinkKey } : keys), { mode: 0o600 });
    try { wrangler(["secret", "bulk", file, "--config", configs[app]], { cwd: dirs[app] }); } finally { await rm(file, { force: true }); }
    log(`deployed ${app}`);
  }
  const state = { mode: "hosted", staffOrigin: origin(NAMES.staff), ownerOrigin: origin(NAMES.owner), sinkOrigin: origin(NAMES.sink), sinkKey, labKey: keys.LOADTEST_KEY,
    cafes: world.cafes, menu: world.menu, seed: { cafes: s.cafes, rows: world.rows, rowsWritten: written }, sub };
  await saveState(state);
  await ready(state, 60);
  await sleep(15_000);
  return state;
}
