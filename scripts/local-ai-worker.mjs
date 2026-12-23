// Starts the Worker locally with the live AI models for browser runs in a sandbox whose workerd cannot reach openrouter.ai: outbound fetches are re-issued by Node through the session proxy (dev.outboundService). Run with NODE_USE_ENV_PROXY=1. Dev only, never deployed.
// Local Worker with live AI, harness-side only (no tracked file is edited).
// workerd ignores the session's HTTPS proxy and cannot resolve openrouter.ai, so this starts the Worker through wrangler's
// programmatic API (unstable_startWorker) with `dev.outboundService`: every fetch() the Worker makes to an outside host is
// re-issued by Node's own fetch (undici), which honours HTTPS_PROXY when NODE_USE_ENV_PROXY=1 and where the sandbox proxy
// injects the OpenRouter key. The Worker only gets OPENROUTER_API_KEY=proxy-injected and AI_MODELS_ENABLED=true as bindings.
// Run: NODE_USE_ENV_PROXY=1 node ai-worker.mjs   (cwd anywhere; D1 must be migrated + seeded in the persist dir first).
// Request and response headers are never logged here.
import { createRequire } from "node:module";
import { resolve } from "node:path";

const root = resolve(new URL("..", import.meta.url).pathname);
const scratch = resolve(process.env.LOCAL_AI_STATE_DIR ?? resolve(root, ".wrangler/local-ai"));
const persistTo = process.env.E2E_PERSIST_TO ?? `${scratch}/state/wrangler`;
const port = Number(process.env.E2E_WORKER_PORT ?? 8789);
const requireFromRepo = createRequire(`${root}/package.json`);
const { unstable_startWorker: startWorker } = await import(requireFromRepo.resolve("wrangler"));
const { pagerKeyPair } = await import(`${root}/scripts/local-pager-keys.mjs`);
const { buildDemoPublic, defaultDemoPublicRoot, watchDemoPublic } = await import(`${root}/scripts/build-demo-public.mjs`);

if (process.env.NODE_USE_ENV_PROXY !== "1" && process.env.HTTPS_PROXY) console.warn("NODE_USE_ENV_PROXY is not 1: Node fetch will not use the proxy.");
process.chdir(root);
await buildDemoPublic();
const watcher = watchDemoPublic();
const vapid = await pagerKeyPair();
const plain = (value) => ({ type: "plain_text", value });

/** Outbound hook: Node re-issues the Worker's outside request. Only host and status are logged. */
const outboundService = async (request) => {
  const url = new URL(request.url);
  const started = Date.now();
  try {
    const response = await globalThis.fetch(request.url, request);
    console.log(`[outbound] ${request.method} ${url.host}${url.pathname} -> ${response.status} ${Date.now() - started}ms`);
    return response;
  } catch (error) {
    console.log(`[outbound] ${request.method} ${url.host}${url.pathname} FAILED ${error?.cause?.code ?? error?.name} ${Date.now() - started}ms`);
    throw error;
  }
};

const worker = await startWorker({
  config: resolve(root, "wrangler.jsonc"),
  assets: defaultDemoPublicRoot,
  bindings: {
    APP_ENV: plain("local"), LOCAL_TEST_AUTH: plain("true"), SITE_SCRIPT_BUNDLE: plain("true"), LOCAL_DEMO_PAGE_SLUG: plain("synthetic-profile"),
    OWNER_ACCESS_ISSUER: plain("https://nextap.cloudflareaccess.com"),
    OWNER_INVITATION_URL_TEMPLATE: plain("https://owner.localhost/owner/invitations/{{token}}"),
    INVITATION_TOKEN_ENCRYPTION_KEY: plain("local-only-invitation-key"),
    VAPID_PUBLIC_KEY: plain(vapid.publicKey), VAPID_PRIVATE_KEY: plain(vapid.privateKey), VAPID_SUBJECT: plain("mailto:pager-local@example.test"),
    OPENROUTER_API_KEY: plain(process.env.OPENROUTER_API_KEY ?? "proxy-injected"), AI_MODELS_ENABLED: plain("true"),
  },
  dev: { persist: persistTo, server: { hostname: "127.0.0.1", port }, inspector: false, watch: false, logLevel: "log", outboundService },
});
await worker.ready;
console.log(`ai-worker ready on http://127.0.0.1:${port}`);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  watcher?.close?.();
  try { await worker.dispose(); } catch { /* already down */ }
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
