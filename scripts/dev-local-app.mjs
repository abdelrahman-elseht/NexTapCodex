// Owns the explicit local staff/owner browser launchers; excludes production and remote Worker execution.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { waitForAuthenticatedLocalWorker } from "./local-worker-readiness.mjs";
import { buildDemoPublic, defaultDemoPublicRoot, watchDemoPublic } from "./build-demo-public.mjs";
import { ensureLocalPagerKeys } from "./local-pager-keys.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const mode = process.argv[2];
if (mode !== "staff" && mode !== "owner") {
  throw new Error("Usage: node scripts/dev-local-app.mjs <staff|owner>");
}

const workerOrigin = "http://127.0.0.1:8789";
const env = { ...process.env, NEXTAP_WORKER_ORIGIN: workerOrigin, NEXTAP_LOCAL_BROWSER_IDENTITY: mode };
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const children = [];
const watchers = [];
let stopping = false;

function start(command, args, childEnv = env) {
  const child = spawn(command, args, { cwd: root, env: childEnv, stdio: "inherit", shell: process.platform === "win32" });
  children.push(child);
  child.on("exit", (code) => {
    if (stopping) return;
    stopping = true;
    for (const other of children) if (other !== child) other.kill("SIGTERM");
    for (const watcher of watchers) watcher.close();
    process.exitCode = code ?? 1;
  });
  return child;
}

async function runSetup(args) {
  await new Promise((resolveExit, reject) => {
    const child = spawn(npm, ["exec", "--", "wrangler", ...args], { cwd: root, env, stdio: "inherit", shell: process.platform === "win32" });
    child.on("error", reject);
    child.on("exit", (code) => code === 0 ? resolveExit() : reject(new Error(`Local Worker setup failed (${args.join(" ")}) with exit code ${code ?? 1}.`)));
  });
}

async function assertPortAvailable(port) {
  await new Promise((resolveListen, reject) => {
    const probe = createServer();
    probe.once("error", () => reject(new Error(`Local dev port ${port} is already in use. Stop that service or choose another port before starting this workflow.`)));
    probe.listen(port, "127.0.0.1", () => probe.close((error) => error ? reject(error) : resolveListen()));
  });
}

async function waitForLocalTestWorker() {
  // First Wrangler start on the HDD can take over 15 s (bundling plus workerd boot), so allow 90 s.
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      const auth = await fetch(new URL("/admin/businesses", workerOrigin), { headers: { "x-local-test-staff": "test-admin" } });
      if (auth.status === 200) return;
    } catch { /* Worker is still starting. */ }
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error(`Local test-auth Worker did not become ready on ${workerOrigin}.`);
}

function stop() {
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  for (const watcher of watchers) watcher.close();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

if (mode === "staff") {
  await assertPortAvailable(8789);
  await assertPortAvailable(5173);
  await ensureLocalPagerKeys(root);
  await runSetup(["d1", "migrations", "apply", "nextap-local", "--local"]);
  await runSetup(["d1", "execute", "nextap-local", "--local", "--file=tests/fixtures/phase1-d1/seed.sql"]);
  // The demo serves a minified copy of the public folder, with the customer page's first-view scripts in one file
  // (build-demo-public.mjs), so a phone on a slow line downloads less. The copy follows edits to the public folder.
  await buildDemoPublic();
  watchers.push(watchDemoPublic());
  start(npm, ["exec", "--", "wrangler", "dev", "--local", "--ip", "127.0.0.1", "--port", "8789",
    "--assets", defaultDemoPublicRoot,
    "--var", "APP_ENV:local", "--var", "LOCAL_TEST_AUTH:true", "--var", "SITE_SCRIPT_BUNDLE:true", "--var", "LOCAL_DEMO_PAGE_SLUG:synthetic-profile",
    "--var", "OWNER_ACCESS_ISSUER:https://nextap.cloudflareaccess.com",
    "--var", "OWNER_INVITATION_URL_TEMPLATE:https://owner.localhost/owner/invitations/{{token}}",
    "--var", "INVITATION_TOKEN_ENCRYPTION_KEY:local-only-invitation-key"]);
  try { await waitForLocalTestWorker(); } catch (error) { stop(); throw error; }
}

if (mode === "owner") {
  await assertPortAvailable(5174);
  try {
    await waitForAuthenticatedLocalWorker(workerOrigin);
  } catch (error) {
    throw new Error(`Start \`npm run dev:staff\` first and keep its authenticated local Worker on 127.0.0.1:8789. Readiness check failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// `owner --built` serves the built owner app (hashed files and the precache in pager-sw.js) on the same port, so a phone can
// test what production ships: the app kept on the phone, the "new version" banner and the pager. Plain `owner` stays `vite dev`.
if (mode === "owner" && process.argv.includes("--built")) {
  await new Promise((resolveBuild, reject) => {
    const build = spawn(npm, ["exec", "--", "vite", "build", "--config", "apps/owner/vite.config.ts"], { cwd: root, env, stdio: "inherit", shell: process.platform === "win32" });
    build.on("error", reject);
    build.on("exit", (code) => code === 0 ? resolveBuild() : reject(new Error(`Owner app build failed with exit code ${code ?? 1}.`)));
  });
  start(npm, ["exec", "--", "vite", "preview", "--config", "apps/owner/vite.config.ts", "--host", "127.0.0.1", "--port", "5174", "--strictPort"]);
} else {
  start(npm, ["exec", "--", "vite", "--config", `apps/${mode}/vite.config.ts`, "--host", "127.0.0.1",
    "--port", mode === "staff" ? "5173" : "5174", "--strictPort"]);
}
