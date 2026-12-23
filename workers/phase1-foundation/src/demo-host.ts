// Owns the front door of the hosted public demo (wrangler config written by scripts/build-demo-hosted.mjs): two Workers,
// one serving the staff app and one the owner app, both on the demo's own D1, R2 and KV and both open with no sign-in.
// It does what the local demo's Vite proxy does (apps/shared/dev-worker-proxy.ts): every request to the Worker acts as
// that app's fixed demo identity, and the owner app's own pages get the app's HTML. Any test identity a visitor sends is
// dropped first, so the demo can only ever act as test-admin (staff) or local-browser-owner (owner).
// Excludes production: it refuses to run unless the Worker is in local test mode with DEMO_APP set, which no
// production config has.
export { OrderBookObject } from "./order-book-object";
import { withFrameGuard } from "./security/request-guards";
import app from "./index";
import type { Env } from "./env";
import type { ExecutionContext } from "@cloudflare/workers-types";

type DemoApp = "staff" | "owner";
type DemoEnv = Env & { DEMO_APP?: string };

export const demoIdentityHeaders: Record<DemoApp, Record<string, string>> = {
  staff: { "x-local-test-staff": "test-admin" },
  owner: { "x-local-test-owner": "local-browser-owner", "x-local-test-owner-email": "owner@example.test" },
};

const isDemoApp = (value: string | undefined): value is DemoApp => value === "staff" || value === "owner";

/** The owner app's pages (/owner/...) are the app's HTML, except the page preview, which is the Worker's own HTML. */
export function isOwnerAppPage(request: Request): boolean {
  const { pathname } = new URL(request.url);
  return (request.method === "GET" || request.method === "HEAD") && /^\/owner(?:\/|$)/.test(pathname) &&
    !pathname.endsWith("/preview") && Boolean(request.headers.get("accept")?.includes("text/html"));
}

/** The request as the demo identity: visitor-sent test headers removed, the app's own added. */
export function asDemoIdentity(request: Request, demoApp: DemoApp): Request {
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) if (name.startsWith("x-local-test-")) headers.delete(name);
  for (const [name, value] of Object.entries(demoIdentityHeaders[demoApp])) headers.set(name, value);
  return new Request(request, { headers });
}

export default {
  async fetch(request: Request, env: DemoEnv, context: ExecutionContext): Promise<Response> {
    if (env.APP_ENV !== "local" || env.LOCAL_TEST_AUTH !== "true" || !isDemoApp(env.DEMO_APP)) {
      return new Response("demo not configured", { status: 503 });
    }
    if (env.DEMO_APP === "owner" && isOwnerAppPage(request)) {
      return withFrameGuard(await env.ASSETS.fetch(new URL("/", request.url).toString()) as unknown as Response);
    }
    return app.fetch(asDemoIdentity(request, env.DEMO_APP), env, context);
  },
};
