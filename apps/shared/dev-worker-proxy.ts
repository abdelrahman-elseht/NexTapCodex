/** Local-only Vite proxy settings for Worker-owned routes; production builds do not consume them. */

import type { ProxyOptions } from "vite";

const WORKER_ROUTES = ["/admin", "/owner", "/api", "/local", "/profile-assets"] as const;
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
        ...(localHeaders ? { configure: (proxy) => proxy.on("proxyReq", (request) => {
          for (const [name, value] of Object.entries(localHeaders)) request.setHeader(name, value);
        }) } : {}),
      };
      if (route === "/owner") {
        options.bypass = (request) => {
          const acceptsHtml = request.headers.accept?.includes("text/html");
          if (request.url?.endsWith("/preview")) return;
          if (
            (request.method === "GET" || request.method === "HEAD") &&
            acceptsHtml
          ) {
            return request.url;
          }
        };
      }
      return [`^${route}(?:/|$)`, options];
    }),
  );
}
