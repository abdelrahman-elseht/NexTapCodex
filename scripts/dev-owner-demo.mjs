/** Starts an opt-in owner demo against a dedicated, persistent local D1 store. */

import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { ensureLocalPagerKeys } from "./local-pager-keys.mjs";

const root = resolve(fileURLToPath(new URL("../", import.meta.url)));
const wrangler = resolve(root, "node_modules/wrangler/bin/wrangler.js");
const ownerVite = resolve(root, "node_modules/vite/bin/vite.js");
const configPath = resolve(root, "wrangler.owner-demo.jsonc");
const persistDirectory = resolve(root, ".wrangler/owner-demo");
const persistRelative = ".wrangler/owner-demo";
const databaseName = "nextap-owner-demo";
const workerOrigin = "http://127.0.0.1:8788";
const config = JSON.parse(
  readFileSync(configPath, "utf8").replace(/,\s*([}\]])/g, "$1"),
);

if (
  config.name !== "nextap-owner-demo-local" ||
  config.d1_databases?.length !== 1 ||
  config.d1_databases[0].database_name !== databaseName ||
  config.d1_databases[0].database_id !== "local-owner-demo-only" ||
  config.vars?.LOCAL_OWNER_DEMO !== undefined ||
  config.vars?.LOCAL_OWNER_DEMO_DATABASE_NAME !== undefined ||
  config.vars?.LOCAL_OWNER_DEMO_PERSIST_DIRECTORY !== undefined ||
  config.vars?.APP_ENV !== "local" ||
  config.vars?.LOCAL_TEST_AUTH !== "false" ||
  persistDirectory !== resolve(root, ".wrangler", "owner-demo")
) {
  throw new Error(
    "Owner demo config failed its isolated local resource checks; refusing to start.",
  );
}

function runWrangler(args) {
  const result = spawnSync(
    process.execPath,
    [wrangler, ...args, "--config", configPath],
    { cwd: root, stdio: "inherit", windowsHide: true },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const localArgs = ["--local", "--persist-to", persistDirectory];
runWrangler([
  "d1",
  "migrations",
  "apply",
  databaseName,
  ...localArgs,
  "--force",
]);
runWrangler([
  "d1",
  "execute",
  databaseName,
  ...localArgs,
  "--file",
  "tests/fixtures/phase2/owner-demo.sql",
]);

const children = [];
let stopping = false;

function start(command, args, options = {}) {
  const child = spawn(process.execPath, [command, ...args], {
    cwd: root,
    stdio: "inherit",
    windowsHide: true,
    ...options,
  });
  children.push(child);
  return child;
}

function stop(signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null) child.kill(signal);
  }
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => stop(signal));
}

await ensureLocalPagerKeys(root);
const worker = start(wrangler, [
  "dev",
  "--config",
  configPath,
  "--local",
  "--ip",
  "127.0.0.1",
  "--port",
  "8788",
  "--persist-to",
  persistDirectory,
  "--var",
  "LOCAL_OWNER_DEMO:1",
  "--var",
  `LOCAL_OWNER_DEMO_DATABASE_NAME:${databaseName}`,
  "--var",
  `LOCAL_OWNER_DEMO_PERSIST_DIRECTORY:${persistRelative}`,
]);
worker.on("exit", (code) => {
  if (!stopping) stop();
  process.exitCode = code ?? 1;
});

try {
  await waitUntilReady();
  const vite = start(
    ownerVite,
    [
      "--config",
      "apps/owner/vite.config.ts",
      "--host",
      "127.0.0.1",
      "--port",
      "5173",
      "--strictPort",
    ],
    { env: { ...process.env, NEXTAP_WORKER_ORIGIN: workerOrigin } },
  );
  vite.on("exit", (code) => {
    if (!stopping) stop();
    process.exitCode = code ?? 1;
  });
} catch (error) {
  stop("SIGTERM");
  throw error;
}

async function waitUntilReady() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline && worker.exitCode === null) {
    try {
      const response = await fetch(`${workerOrigin}/health`);
      if (response.ok) return;
    } catch {
      // The isolated Worker is still starting.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 500));
  }
  throw new Error(
    "Isolated owner demo Worker did not become ready within 120 seconds.",
  );
}
