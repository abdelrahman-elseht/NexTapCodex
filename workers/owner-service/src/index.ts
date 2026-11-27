import { handleOwnerRoute, type OwnerServiceEnvironment } from "../../phase1-foundation/src/owner-service/routes";
import { resolveAccessOwner } from "../../phase1-foundation/src/access-jwt";
import { createPagesPromotionProvider } from "../../phase1-foundation/src/publication/static-pages/promotion";
import { assertPagesTargetLease } from "../../phase1-foundation/src/publication/pages-target-lease";
import { handleScheduledTick, type ScheduleRuntimeDependencies } from "../scheduler";
import { prepareAcceptedScheduleTransitionCandidate } from "../../phase1-foundation/src/owner-service/publication";
import { createSchedulePublicationHooks } from "../../phase1-foundation/src/owner-service/publication-hooks";
import { activateAcceptedScheduleWork } from "../../phase1-foundation/src/publication/activation";
import { createWorkerImageTransformer } from "../../phase1-foundation/src/publication/media/worker-transformer";
import { createSentryScheduleCheckInReporter } from "../sentry-checkin";

interface OwnerEnvironment extends OwnerServiceEnvironment {
  ASSETS: { fetch(request: Request): Promise<Response> };
  CLOUDFLARE_PAGES_ACCOUNT_ID?: string;
  CLOUDFLARE_PAGES_PROJECT_NAME?: string;
  CLOUDFLARE_PAGES_API_TOKEN?: string;
  NEXTAP_PUBLIC_ORIGIN?: string;
  SENTRY_DSN?: string;
}

const PRIVATE_ASSET_PATHS = new Set([
  "/owner/",
  "/owner/index.html",
  "/owner/app.js",
  "/owner/catalog.js",
  "/owner/styles.css",
  "/nextap_logo_vector.svg",
  "/fonts/alexandria-400.v1.woff2",
  "/fonts/alexandria-600.v1.woff2",
  "/fonts/alexandria-700.v1.woff2",
]);

const ownerWorker = {
  async fetch(request: Request, env: OwnerEnvironment): Promise<Response> {
    const url = new URL(request.url);
    const identity = await resolveAccessOwner(request, env).catch(() => null);
    if (!identity) return new Response("Unauthorized", { status: 401, headers: privateHeaders() });

    if (url.pathname === "/" || url.pathname === "/owner") {
      return new Response(null, {
        status: 302,
        headers: { location: "/owner/", ...privateHeaders() },
      });
    }
    if (PRIVATE_ASSET_PATHS.has(url.pathname)) {
      const response = await env.ASSETS.fetch(request);
      const headers = new Headers(response.headers);
      for (const [key, value] of Object.entries(privateHeaders())) headers.set(key, value);
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }
    const pagesPromotion = createPagesPromotionProvider({
      accountId: env.CLOUDFLARE_PAGES_ACCOUNT_ID,
      projectName: env.CLOUDFLARE_PAGES_PROJECT_NAME,
      apiToken: env.CLOUDFLARE_PAGES_API_TOKEN,
      publicOrigin: env.NEXTAP_PUBLIC_ORIGIN,
      assertLease: (lease) => assertPagesTargetLease(env.NEXTAP_DB, { ...lease, now: new Date().toISOString() }),
    });
    const ownerResponse = await handleOwnerRoute(request, env, resolveAccessOwner, pagesPromotion);
    return ownerResponse ?? new Response("Not found", { status: 404, headers: privateHeaders() });
  },

  async scheduled(controller: { cron: string; scheduledTime: number; noRetry(): void }, env: OwnerEnvironment): Promise<void> {
    const pagesPromotion = createPagesPromotionProvider({
      accountId: env.CLOUDFLARE_PAGES_ACCOUNT_ID,
      projectName: env.CLOUDFLARE_PAGES_PROJECT_NAME,
      apiToken: env.CLOUDFLARE_PAGES_API_TOKEN,
      publicOrigin: env.NEXTAP_PUBLIC_ORIGIN,
      assertLease: (lease) => assertPagesTargetLease(env.NEXTAP_DB, { ...lease, now: new Date().toISOString() }),
    });
    const dependencies = createSchedulerDependencies(env, pagesPromotion);
    await handleScheduledTick(dependencies, controller);
  },
};

export default ownerWorker;

function privateHeaders(): Record<string, string> {
  return {
    "cache-control": "private, no-store, max-age=0",
    "pragma": "no-cache",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  };
}

function createSchedulerDependencies(
  env: OwnerEnvironment,
  pagesPromotion: ReturnType<typeof createPagesPromotionProvider>,
): ScheduleRuntimeDependencies {
  return {
    db: env.NEXTAP_DB,
    checkInReporter: createSentryScheduleCheckInReporter({
      dsn: env.SENTRY_DSN,
      environment: env.APP_ENV ?? "staging",
    }),
    executor: {
      async prepareCandidate({ work, lease, now }) {
        const prepared = await prepareAcceptedScheduleTransitionCandidate({
          db: env.NEXTAP_DB,
          work: { ...work, dueAtUtc: work.dueAtUtc },
          lease,
          now,
        });
        if (!prepared.ok) throw new Error(prepared.code);
        return prepared.candidateId;
      },
      async execute({ work, lease, now, assertLease }) {
        if (!work.candidateId) return { status: "failed", reason: "schedule_candidate_missing" } as const;
        const acceptedWork = {
          id: work.id,
          scheduleId: work.scheduleId,
          generation: work.generation,
          operationId: work.operationId,
          candidateId: work.candidateId,
          businessId: work.businessId,
          pageId: work.pageId,
        };
        const activation = await activateAcceptedScheduleWork({
          db: env.NEXTAP_DB,
          publicMedia: env.NEXTAP_PUBLIC_MEDIA,
          privateMedia: env.NEXTAP_PRIVATE_MEDIA,
          transformer: env.NEXTAP_IMAGES ? createWorkerImageTransformer(env.NEXTAP_IMAGES) : undefined,
          idempotencyKey: work.operationId,
          mediaBaseUrl: env.NEXTAP_PUBLIC_MEDIA_BASE_URL,
          webAnalyticsToken: env.CLOUDFLARE_WEB_ANALYTICS_TOKEN,
        }, {
          work: acceptedWork,
          lease,
          now,
          createPublicationHooks: ({ pagesLease }) => createSchedulePublicationHooks({
            env,
            provider: pagesPromotion,
            work: acceptedWork,
            lease,
            pagesLease,
            assertLease,
          }),
        });
        if (activation.ok && "pending" in activation) return { status: "pending", reason: activation.phase } as const;
        return activation.ok ? { status: "delivered" } as const : { status: "failed", reason: activation.error.code } as const;
      },
    },
  };
}

