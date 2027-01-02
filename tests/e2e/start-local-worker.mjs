import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";
import process from "node:process";
import { experimental_readRawConfig } from "wrangler";
import { pagerKeyPair } from "../../scripts/local-pager-keys.mjs";

const root = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const wrangler = resolve(root, "node_modules/wrangler/bin/wrangler.js");
// NEXTAP_E2E_STATE_DIR lets machines whose repo sits on a slow disk keep local D1/R2 state on an SSD
// (see docs/known-issues/local-tooling.md).
const stateRoot = resolve(process.env.NEXTAP_E2E_STATE_DIR ?? resolve(root, ".wrangler/e2e"));
const persistTo = resolve(stateRoot, process.env.PLAYWRIGHT_RUN_ID ?? randomUUID());
const workerOrigin = "http://127.0.0.1:8787";

function run(args) {
  const result = spawnSync(process.execPath, [wrangler, ...args], {
    cwd: root,
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run([
  "d1",
  "migrations",
  "apply",
  "nextap-local",
  "--local",
  "--persist-to",
  persistTo,
  "--force",
]);
run([
  "d1",
  "execute",
  "nextap-local",
  "--local",
  "--persist-to",
  persistTo,
  "--file",
  "tests/fixtures/phase1-d1/seed.sql",
]);
run([
  "d1",
  "execute",
  "nextap-local",
  "--local",
  "--persist-to",
  persistTo,
  "--file",
  "tests/fixtures/phase2/seed.sql",
]);

// The journey specs (journey-push.ts) seed a pager phone straight into the local D1 file, so they need its folder, and the
// Worker needs push keys to sign the pager's Web Push calls (the launcher otherwise has none: guest orders answer 503).
mkdirSync(stateRoot, { recursive: true });
writeFileSync(resolve(stateRoot, "current-persist-dir.txt"), persistTo);
const vapid = await pagerKeyPair();

// The bot's calls go to a second local Worker instead of Telegram (fake-telegram-worker.mjs). Only a service binding can say
// so, and only this throwaway copy of the local config has it: no deployed config does, and no variable holds an address.
const { rawConfig } = experimental_readRawConfig({ config: resolve(root, "wrangler.jsonc") });
const workerConfig = resolve(persistTo, "wrangler.e2e.json"), telegramConfig = resolve(persistTo, "wrangler.fake-telegram.json");
mkdirSync(persistTo, { recursive: true });
writeFileSync(telegramConfig, JSON.stringify({ name: "nextap-e2e-fake-telegram", main: resolve(root, "tests/e2e/fake-telegram-worker.mjs"), compatibility_date: rawConfig.compatibility_date }));
writeFileSync(workerConfig, JSON.stringify({ ...rawConfig, main: resolve(root, rawConfig.main), assets: { ...rawConfig.assets, directory: resolve(root, rawConfig.assets.directory) },
  d1_databases: rawConfig.d1_databases.map((one) => ({ ...one, migrations_dir: resolve(root, one.migrations_dir) })),
  services: [{ binding: "TELEGRAM_API", service: "nextap-e2e-fake-telegram" }] }));

const worker = spawn(
  process.execPath,
  [
    wrangler,
    "dev",
    "--config",
    workerConfig,
    "--config",
    telegramConfig,
    "--local",
    "--ip",
    "127.0.0.1",
    "--port",
    "8787",
    "--persist-to",
    persistTo,
    "--var",
    "LOCAL_TEST_AUTH:true",
    "--var",
    "OWNER_ACCESS_ISSUER:https://nextap.cloudflareaccess.com",
    "--var",
    "OWNER_ACCESS_AUD:phase2-local-test",
    "--var",
    `VAPID_PUBLIC_KEY:${vapid.publicKey}`,
    "--var",
    `VAPID_PRIVATE_KEY:${vapid.privateKey}`,
    "--var",
    "VAPID_SUBJECT:mailto:e2e@example.test",
    // Owner invitations are encrypted before they are queued (domain/invitation-delivery.ts); local-only values, as in
    // scripts/dev-local-app.mjs. Without them an invitation answers 503 and nothing is stored.
    "--var",
    "OWNER_INVITATION_URL_TEMPLATE:https://owner.localhost/owner/invitations/{{token}}",
    "--var",
    "INVITATION_TOKEN_ENCRYPTION_KEY:local-only-invitation-key",
    // The bot, played by journey-telegram.ts: made-up values, of use nowhere else.
    "--var",
    "TELEGRAM_BOT_USERNAME:nextap_local_bot",
    "--var",
    "TELEGRAM_BOT_TOKEN:1:local-only",
    "--var",
    "TELEGRAM_WEBHOOK_SECRET:local-only-telegram-webhook-secret-00001",
  ],
  { cwd: root, stdio: "inherit", windowsHide: true },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => worker.kill(signal));
worker.on("exit", (code) => process.exit(code ?? 1));

await waitUntilReady();
await ensurePublishedFixture();

async function waitUntilReady() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try {
      const response = await globalThis.fetch(`${workerOrigin}/health`);
      if (response.ok) return;
    } catch {
      /* The Worker is still starting. */
    }
    await new Promise((resolvePromise) =>
      globalThis.setTimeout(resolvePromise, 500),
    );
  }
  throw new Error("Local E2E Worker did not become ready within 120 seconds.");
}

async function ensurePublishedFixture() {
  const staffHeaders = {
    "x-local-test-staff": "test-admin",
    "content-type": "application/json",
  };
  const pagePath = "/admin/businesses/biz-test-001/pages/page-test-001";
  const catalog = await globalThis.fetch(`${workerOrigin}${pagePath}/catalog`, {
    headers: staffHeaders,
  });
  if (!catalog.ok)
    throw new Error(
      `Could not load synthetic catalog fixture (${catalog.status}).`,
    );
  const catalogValue = await catalog.json();
  const publicCatalog = await globalThis.fetch(
    `${workerOrigin}/local/live/b/synthetic-profile/catalog`,
  );
  if (publicCatalog.status === 404) {
    await assertOk(
      await globalThis.fetch(`${workerOrigin}${pagePath}/catalog/publish`, {
        method: "POST",
        headers: staffHeaders,
        body: JSON.stringify({ expectedRevision: catalogValue.revision }),
      }),
      "publish synthetic catalog",
    );
  }

  const liveProfile = await globalThis.fetch(
    `${workerOrigin}/local/live/b/synthetic-profile`,
  );
  if (liveProfile.status === 404) {
    const page = await globalThis.fetch(`${workerOrigin}${pagePath}`, {
      headers: staffHeaders,
    });
    const pageValue = await page.json();
    await assertOk(
      await globalThis.fetch(`${workerOrigin}${pagePath}/publish`, {
        method: "POST",
        headers: staffHeaders,
        body: JSON.stringify({
          expectedDraftRevision: pageValue.draftRevision,
          operationId: "phase2-e2e-initial",
          idempotencyKey: "phase2-e2e-initial",
        }),
      }),
      "publish synthetic profile",
    );
  }
}

async function assertOk(response, operation) {
  if (response.ok) return;
  throw new Error(
    `Could not ${operation} (${response.status}): ${await response.text()}`,
  );
}
