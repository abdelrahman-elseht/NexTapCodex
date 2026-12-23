// Owns the isolated copy of the local app the Help pictures are taken from: its own temporary folder (D1, R2, KV, Worker
// config, built owner app), its own free ports and the public demo's data. It never reads or writes the repository's
// .wrangler folder or .dev.vars, and stops only the processes it started.
import { spawn, spawnSync } from "node:child_process";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { compatibilityDate } from "../build-demo-hosted.mjs";
import { pagerKeyPair } from "../local-pager-keys.mjs";

/** Ports the developer launchers and the browser tests use. */
const TAKEN = new Set([4193, 4194, 5173, 5174, 8787, 8788, 8789]);
/** The public demo's data (infra/cloudflare/PUBLIC_DEMO.md). */
const SEEDS = ["tests/fixtures/phase1-d1/seed.sql", "tests/fixtures/public-demo/owner-link.sql"];
/** The demo owner has finished setting up, so the app opens its screens and not the setup wizard. */
const SETUP_DONE = "INSERT OR IGNORE INTO owner_onboarding_progress(business_id,page_id,step,completed_at,updated_at) VALUES ('biz-test-001','page-test-001','done','2026-12-12T00:00:00.000Z','2026-12-12T00:00:00.000Z');";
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

async function workerConfig(root) {
  const keys = await pagerKeyPair();
  return {
    name: `nextap-help-shots-${process.pid}`,
    main: join(root, "workers/phase1-foundation/src/index.ts"),
    compatibility_date: await compatibilityDate(),
    assets: { directory: join(root, "workers/phase1-foundation/public"), binding: "ASSETS", run_worker_first: ["/admin/*", "/api/*", "/local/*", "/owner/*", "/health"] },
    // No sign-in secrets: the local test identity, and a push key pair made for this run only.
    vars: { APP_ENV: "local", LOCAL_TEST_AUTH: "true", LOCAL_DEMO_PAGE_SLUG: "synthetic-profile", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://nextap.cloudflareaccess.com", INVITATION_TOKEN_ENCRYPTION_KEY: "help-shots-local-only",
      VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VAPID_SUBJECT: "mailto:help-shots@example.test" },
    d1_databases: [{ binding: "DB", database_name: DATABASE, database_id: "local-help-shots-only", migrations_dir: join(root, "infra/cloudflare/d1/migrations") }],
    r2_buckets: [{ binding: "PUBLIC_OUTPUT", bucket_name: "help-shots-public" }, { binding: "PRIVATE_MEDIA", bucket_name: "help-shots-private" }],
    kv_namespaces: [{ binding: "LOOKUP_CACHE", id: "local-help-shots-only" }],
    durable_objects: { bindings: [{ name: "ORDER_BOOK", class_name: "OrderBookObject" }] },
    migrations: [{ tag: "order-book-v1", new_sqlite_classes: ["OrderBookObject"] }],
  };
}

/** Starts the app. `origin` serves the built owner app, signed in as the demo owner; `reset` puts the demo data back. */
export async function startApp(root) {
  const work = await mkdtemp(join(tmpdir(), "nextap-help-shots-"));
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
    const result = spawnSync(process.execPath, [wrangler, ...args, "--config", config], { cwd: work, env, encoding: "utf8" });
    if (result.status !== 0) throw new Error(`help-shots: wrangler ${args.slice(0, 3).join(" ")} failed:\n${result.stdout}\n${result.stderr}`);
  };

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
    await preview?.close();
    preview = null;
    await stopWorker();
    await rm(work, { recursive: true, force: true });
  }

  try {
    await writeFile(config, JSON.stringify(await workerConfig(root), null, 2));
    run(["d1", "migrations", "apply", DATABASE, "--local", "--persist-to", data]);
    const setupDone = join(work, "setup-done.sql");
    await writeFile(setupDone, SETUP_DONE);
    for (const seed of [...SEEDS.map((file) => join(root, file)), setupDone]) run(["d1", "execute", DATABASE, "--local", "--persist-to", data, "--file", seed]);
    await cp(data, seeded, { recursive: true });
    const workerPort = await freePort();
    await startWorker(workerPort);
    // Read by apps/owner/vite.config.ts when it loads: where the Worker is, who is signed in, and a cache of its own.
    Object.assign(process.env, { NEXTAP_WORKER_ORIGIN: `http://127.0.0.1:${workerPort}`, NEXTAP_LOCAL_BROWSER_IDENTITY: "owner", NEXTAP_VITE_CACHE_DIR: join(work, "vite") });
    const vite = await import("vite");
    const options = { configFile: join(root, "apps/owner/vite.config.ts"), logLevel: "error", build: { outDir: join(work, "app"), emptyOutDir: true } };
    await vite.build(options);
    const port = await freePort();
    preview = await vite.preview({ ...options, preview: { host: "127.0.0.1", port, strictPort: true } });
    return {
      origin: `http://127.0.0.1:${port}`,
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
