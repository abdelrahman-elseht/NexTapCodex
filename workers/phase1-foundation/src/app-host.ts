// Owns the front door of the real hosted environments (staging first; wrangler config written by
// scripts/build-staging-hosted.mjs): two Workers on the same D1, R2 and KV, one serving the staff app (and the customer
// page) and one the owner app. Sign-in is Cloudflare Access in front of each Worker; the app checks the Access token on
// every request (security/identity.ts), as in production.
// Unlike the public demo (demo-host.ts) it never adds an identity: any test identity a visitor sends is dropped, and it
// refuses to answer in local test mode, so a hosted environment can never act as a test user.
// Only the staff Worker runs the scheduled work, so one database never gets two cron runs.
// Export only functions, the order-check Durable Object class and the default handler: Wrangler treats every export of a
// Worker entry as an entrypoint.
export { OrderBookObject } from "./order-book-object";
import app, { scheduled } from "./index";
import { isOwnerAppPage } from "./demo-host";
import { withFrameGuard } from "./security/request-guards";
import type { Env } from "./env";
import { publicStaticKey, serveStaticObject } from "./domain/public-static-serve";
import type { ExecutionContext, ScheduledController } from "@cloudflare/workers-types";

type HostedApp = "staff" | "owner";
/** PUBLIC_HOST_FROM_R2 "true": the staff Worker also serves the guest page's static files (/b/<slug>, its photos, menu,
 *  Wi-Fi QR and hashed site files) from PUBLIC_OUTPUT, standing in for the static host until the environment has a
 *  hostname in front of R2. Staging sets it (scripts/build-staging-hosted.mjs); production never does. */
type HostedEnv = Env & { HOSTED_APP?: string; PUBLIC_HOST_FROM_R2?: string };

const hostedEnvironments = ["staging", "production"] as const;

const isHostedApp = (value: string | undefined): value is HostedApp => value === "staff" || value === "owner";

/** Why this Worker must not answer, or null when its settings are a real hosted environment. */
export function hostedConfigProblem(env: HostedEnv): string | null {
  if (!(hostedEnvironments as readonly string[]).includes(env.APP_ENV)) return "APP_ENV";
  if (env.LOCAL_TEST_AUTH === "true") return "LOCAL_TEST_AUTH";
  if (!isHostedApp(env.HOSTED_APP)) return "HOSTED_APP";
  if (env.LOCAL_OWNER_DEMO !== undefined) return "LOCAL_OWNER_DEMO";
  return null;
}

/** The request with every test identity header removed. */
export function withoutTestIdentity(request: Request): Request {
  const headers = new Headers(request.headers);
  let changed = false;
  for (const name of [...headers.keys()]) if (name.startsWith("x-local-test-")) { headers.delete(name); changed = true; }
  return changed ? new Request(request, { headers }) : request;
}

/** A guest page file from PUBLIC_OUTPUT when this Worker stands in for the static host, or null to let the app answer. */
export async function staticHostFile(request: Request, env: HostedEnv): Promise<Response | null> {
  if (env.HOSTED_APP !== "staff" || env.PUBLIC_HOST_FROM_R2 !== "true") return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const key = publicStaticKey(new URL(request.url).pathname);
  if (!key) return null;
  return serveStaticObject(env.PUBLIC_OUTPUT, key, request.headers.get("if-none-match") ?? undefined, request.method);
}

export default {
  async fetch(request: Request, env: HostedEnv, context: ExecutionContext): Promise<Response> {
    const problem = hostedConfigProblem(env);
    if (problem) {
      console.error(`app_host_not_configured:${problem}`);
      return new Response("not configured", { status: 503 });
    }
    if (env.HOSTED_APP === "owner" && isOwnerAppPage(request)) {
      return withFrameGuard(await env.ASSETS.fetch(new URL("/", request.url).toString()) as unknown as Response);
    }
    const fromR2 = await staticHostFile(request, env);
    if (fromR2) return fromR2;
    return app.fetch(withoutTestIdentity(request), env, context);
  },
  async scheduled(controller: ScheduledController, env: HostedEnv, context: ExecutionContext): Promise<void> {
    if (hostedConfigProblem(env) || env.HOSTED_APP !== "staff") return;
    await scheduled(controller as never, env, context as never);
  },
};
