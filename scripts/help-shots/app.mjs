// Owns the isolated copies of the local app the Help pictures are taken from: one build of the owner app, and per language
// its own temporary folder (D1, R2, KV, Worker config), its own free ports and the demo data (seed.mjs). It never reads or
// writes the repository's .wrangler folder or .dev.vars, and stops only the processes it started.
import { spawn, spawnSync } from "node:child_process";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { compatibilityDate } from "../build-demo-hosted.mjs";
import { pagerKeyPair } from "../local-pager-keys.mjs";
import { SLUG, seedApi, seedSql } from "./seed.mjs";

/** Ports the developer launchers and the browser tests use. */
const TAKEN = new Set([4193, 4194, 5173, 5174, 8787, 8788, 8789]);
const DATABASE = "nextap-help-shots";

async function freePort() {
  for (;;) {
    const port = await new Promise((done, fail) => {
      const probe = createServer();
      probe.once("error", fail);
      probe.listen(0, "127.0.0.1", () => { const { port: found } = probe.address(); probe.close(() => done(found)); });
    });
    if (!TAKEN.has(port)) return port;
  }
}

async function workerConfig(root, keys, name) {
  return {
    name: `nextap-help-shots-${process.pid}-${name}`,
    main: join(root, "workers/phase1-foundation/src/index.ts"),
    compatibility_date: await compatibilityDate(),
    assets: { directory: join(root, "workers/phase1-foundation/public"), binding: "ASSETS", run_worker_first: ["/admin/*", "/api/*", "/local/*", "/owner/*", "/health"] },
    // No sign-in secrets: the local test identity, and a push key pair made for this run only.
    vars: { APP_ENV: "local", LOCAL_TEST_AUTH: "true", LOCAL_DEMO_PAGE_SLUG: SLUG, SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://nextap.cloudflareaccess.com", INVITATION_TOKEN_ENCRYPTION_KEY: "help-shots-local-only",
      VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VAPID_SUBJECT: "mailto:help-shots@example.test" },
    d1_databases: [{ binding: "DB", database_name: DATABASE, database_id: "local-help-shots-only", migrations_dir: join(root, "infra/cloudflare/d1/migrations") }],
    r2_buckets: [{ binding: "PUBLIC_OUTPUT", bucket_name: "help-shots-public" }, { binding: "PRIVATE_MEDIA", bucket_name: "help-shots-private" }],
    kv_namespaces: [{ binding: "LOOKUP_CACHE", id: "local-help-shots-only" }],
    durable_objects: { bindings: [{ name: "ORDER_BOOK", class_name: "OrderBookObject" }] },
    migrations: [{ tag: "order-book-v1", new_sqlite_classes: ["OrderBookObject"] }],
  };
}

/** Read by apps/owner/vite.config.ts when it loads: where the Worker is, who is signed in, and a cache of its own. */
function viteSetup(root, work, workerPort) {
  Object.assign(process.env, { NEXTAP_WORKER_ORIGIN: `http://127.0.0.1:${workerPort}`, NEXTAP_LOCAL_BROWSER_IDENTITY: "owner", NEXTAP_VITE_CACHE_DIR: join(work, "vite") });
  return { configFile: join(root, "apps/owner/vite.config.ts"), logLevel: "error" };
}

/** The built owner app, shared by the instances. */
export async function buildApp(root) {
  const work = await mkdtemp(join(tmpdir(), "nextap-help-shots-build-"));
  const out = join(work, "app");
  const vite = await import("vite");
  await vite.build({ ...viteSetup(root, work, 8787), build: { outDir: out, emptyOutDir: true } });
  return { out, remove: () => rm(work, { recursive: true, force: true }) };
}

/**
 * Starts one app with the demo data in `locale`. `origin` serves the built owner app, signed in as the demo owner; `reset`
 * puts the demo data back. Call one at a time: the preview server reads the Worker's address from the environment.
 */
export async function startApp(root, { build, locale }) {
  const work = await mkdtemp(join(tmpdir(), `nextap-help-shots-${locale}-`));
  const config = join(work, "wrangler.json");
  const data = join(work, "data");
  const seeded = join(work, "seeded");
  const wrangler = join(root, "node_modules/wrangler/bin/wrangler.js");
  const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true", CLOUDFLARE_CF_FETCH_ENABLED: "false",
    WRANGLER_LOG_PATH: join(work, "logs"), WRANGLER_REGISTRY_PATH: join(work, "registry") };
  let worker = null;
  let preview = null;
  let log = "";

  const run = (args) => {
    // The list of applied migrations alone is longer than spawnSync's 1 MB default.
    const result = spawnSync(process.execPath, [wrangler, ...args, "--config", config], { cwd: work, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    if (result.status !== 0) throw new Error(`help-shots: wrangler ${args.slice(0, 3).join(" ")} failed:\n${result.stdout}\n${result.stderr}`);
  };

  // Vite's preview server ends the process on SIGTERM by itself: the Worker's group must still not outlive it.
  const orphan = () => {
    if (!worker || process.platform === "win32") return;
    try { process.kill(-worker.pid, "SIGKILL"); } catch { /* already gone */ }
  };
  process.on("exit", orphan);

  async function stopWorker() {
    const child = worker;
    worker = null;
    if (!child || child.exitCode !== null) return;
    const gone = new Promise((done) => child.once("exit", done));
    // Wrangler starts workerd under itself: the whole group goes.
    const end = (signal) => {
      if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
      else try { process.kill(-child.pid, signal); } catch { /* already gone */ }
    };
    end("SIGTERM");
    const hard = setTimeout(() => end("SIGKILL"), 5_000);
    await gone;
    clearTimeout(hard);
    end("SIGKILL");
  }

  async function startWorker(port) {
    const inspector = await freePort();
    log = "";
    worker = spawn(process.execPath, [wrangler, "dev", "--config", config, "--local", "--ip", "127.0.0.1", "--port", String(port),
      "--inspector-port", String(inspector), "--persist-to", data], { cwd: work, env, detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"] });
    for (const stream of [worker.stdout, worker.stderr]) stream.on("data", (chunk) => { log = (log + chunk).slice(-4000); });
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline && worker.exitCode === null) {
      try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return; } catch { /* still starting */ }
      await new Promise((done) => setTimeout(done, 250));
    }
    throw new Error(`help-shots: the local Worker did not start:\n${log}`);
  }

  async function stop() {
    // The Worker first: closing the preview server can wait for a connection that is still open.
    await stopWorker();
    await preview?.close();
    preview = null;
    process.off("exit", orphan);
    await rm(work, { recursive: true, force: true });
  }

  try {
    await writeFile(config, JSON.stringify(await workerConfig(root, await pagerKeyPair(), locale), null, 2));
    run(["d1", "migrations", "apply", DATABASE, "--local", "--persist-to", data]);
    for (const [index, sql] of (await seedSql(root, locale)).entries()) {
      const file = join(work, `seed-${index}.sql`);
      await writeFile(file, sql);
      run(["d1", "execute", DATABASE, "--local", "--persist-to", data, "--file", file]);
    }
    const workerPort = await freePort();
    await startWorker(workerPort);
    const vite = await import("vite");
    const port = await freePort();
    preview = await vite.preview({ ...viteSetup(root, work, workerPort), build: { outDir: build.out },
      preview: { host: "127.0.0.1", port, strictPort: true } });
    const origin = `http://127.0.0.1:${port}`;
    // What only the app's own requests can make (offers, planned changes, photos), then the copy every job starts from.
    await seedApi(root, origin, locale);
    await stopWorker();
    await cp(data, seeded, { recursive: true });
    await startWorker(workerPort);
    return {
      origin,
      async reset() {
        await stopWorker();
        await rm(data, { recursive: true, force: true });
        await cp(seeded, data, { recursive: true });
        await startWorker(workerPort);
      },
      stop,
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
