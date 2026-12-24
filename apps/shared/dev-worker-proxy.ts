/** Local-only Vite proxy settings for Worker-owned routes; production builds do not consume them. */

import type { ClientRequest, IncomingMessage, ServerResponse } from "node:http";
import type { ProxyOptions } from "vite";
import { sitePageColor } from "../../workers/phase1-foundation/src/profile-ui/site/site-page-color";

// /b, /media, /catalogs, /publications and /sw.js are the static host's paths: the local Worker stands in for it, so a phone
// can open a published page at /b/<slug> (where the offline service worker registers) through the demo port.
const WORKER_ROUTES = ["/admin", "/owner", "/api", "/local", "/profile-assets", "/b", "/media", "/catalogs", "/publications", "/sw.js"] as const;
const DEFAULT_WORKER_ORIGIN = "http://127.0.0.1:8787";

export function resolveLocalWorkerOrigin(
  value: string | undefined = process.env.NEXTAP_WORKER_ORIGIN,
): string {
  const origin = new URL(value ?? DEFAULT_WORKER_ORIGIN);
  if (
    origin.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname) ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  ) {
    throw new Error(
      "NEXTAP_WORKER_ORIGIN must be a plain HTTP origin on localhost.",
    );
  }
  return origin.origin;
}

/** The page a page load gets while the local Worker is not answering (wrangler reloads it on every source change). Vite's
 * proxy would answer with an empty 500, which a phone shows as a blank white screen; this one is the site's page colour and
 * loads the page again a second later, so a refresh during a reload never flashes another colour. Local development only. */
export const workerRestartPage = `<!doctype html><html style="background-color:${sitePageColor}"><head><meta charset="utf-8">`
  + `<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="${sitePageColor}">`
  + `<meta http-equiv="refresh" content="1"><title></title><style>html, body { margin: 0; min-height: 100%; background: ${sitePageColor}; }</style>`
  + `</head><body></body></html>`;

type ProxyErrorTarget = Pick<ServerResponse, "headersSent" | "writableEnded" | "writeHead" | "end">;

/** Answers a page load (a GET that accepts HTML) with workerRestartPage when the proxy cannot reach the Worker; any other
 * request keeps Vite's own error answer. Runs before Vite's handler, which leaves a response that has already been sent. */
const isPageResponse = (response: unknown): response is ProxyErrorTarget =>
  typeof response === "object" && response !== null && "writeHead" in response && "end" in response;

export function answerPageLoadsWhileWorkerRestarts(
  _error: Error,
  request: Pick<IncomingMessage, "method" | "headers">,
  response: unknown,
): void {
  if (!isPageResponse(response) || response.headersSent || response.writableEnded) return;
  if (request.method !== "GET" || !request.headers.accept?.includes("text/html")) return;
  response.writeHead(503, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "1" });
  response.end(workerRestartPage);
}

export function createLocalWorkerProxy(
  origin = resolveLocalWorkerOrigin(),
): Record<string, ProxyOptions> {
  const identity = process.env.NEXTAP_LOCAL_BROWSER_IDENTITY;
  const localHeaders = identity === "staff"
    ? { "x-local-test-staff": "test-admin" }
    : identity === "owner"
      ? { "x-local-test-owner": "local-browser-owner", "x-local-test-owner-email": "owner@example.test" }
      : undefined;
  return Object.fromEntries(
    WORKER_ROUTES.map((route) => {
      const options: ProxyOptions = {
        target: origin,
        changeOrigin: false,
        secure: false,
        // the live connections: the guest page's (routes/pager-ready.ts) and the staff apps' (routes/order-live-staff.ts)
        ws: route === "/api" || route === "/owner",
        configure: (proxy) => {
          proxy.on("error", answerPageLoadsWhileWorkerRestarts);
          const identify = (request: ClientRequest) => {
            for (const [name, value] of Object.entries(localHeaders ?? {})) request.setHeader(name, value);
          };
          if (localHeaders) {
            proxy.on("proxyReq", identify);
            proxy.on("proxyReqWs", identify);
          }
        },
      };
      if (route === "/owner") {
        options.bypass = (request) => {
          const acceptsHtml = request.headers.accept?.includes("text/html");
          // The page preview (Edit and ?view=customer) is the Worker's HTML, so test the path without its query string.
          if (new URL(request.url ?? "/", "http://local").pathname.endsWith("/preview")) return;
          if (
            (request.method === "GET" || request.method === "HEAD") &&
            acceptsHtml
          ) {
            return request.url;
          }
        };
      }
      return [`^${route.replaceAll(".", "\\.")}(?:/|$)`, options];
    }),
  );
}
