/** Exercises Vite's actual proxy middleware against a local Worker-shaped HTTP server. */

import { createServer as createHttpServer } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createServer as createViteServer, type ViteDevServer } from "vite";
import {
  answerPageLoadsWhileWorkerRestarts,
  createLocalWorkerProxy,
  resolveLocalWorkerOrigin,
  workerRestartPage,
} from "@/apps/shared/dev-worker-proxy";
import { sitePageColor } from "@/workers/phase1-foundation/src/profile-ui/site/site-page-color";

const viteServers: ViteDevServer[] = [];
const upstreamServers: ReturnType<typeof createHttpServer>[] = [];

afterEach(async () => {
  await Promise.all(viteServers.splice(0).map((server) => server.close()));
  await Promise.all(
    upstreamServers.splice(0).map(
      (server) =>
        new Promise<void>((resolveClose, reject) => {
          server.close((error) => (error ? reject(error) : resolveClose()));
        }),
    ),
  );
});

describe("local Vite Worker proxy", () => {
  it("keeps demo authentication markers out of the static Wrangler config", () => {
    const config = JSON.parse(
      readFileSync(
        resolve(process.cwd(), "wrangler.owner-demo.jsonc"),
        "utf8",
      ).replace(/^\s*\/\/.*$/gm, "").replace(/,\s*([}\]])/g, "$1"),
    );

    expect(config.d1_databases).toHaveLength(1);
    expect(config.d1_databases[0]).toMatchObject({
      binding: "DB",
      database_name: "nextap-owner-demo",
      database_id: "local-owner-demo-only",
    });
    expect(config.vars.APP_ENV).toBe("local");
    expect(config.vars.LOCAL_TEST_AUTH).toBe("false");
    expect(config.vars.LOCAL_OWNER_DEMO).toBeUndefined();
    expect(config.vars.LOCAL_OWNER_DEMO_DATABASE_NAME).toBeUndefined();
    expect(config.vars.LOCAL_OWNER_DEMO_PERSIST_DIRECTORY).toBeUndefined();
  });

  it("forwards Worker routes and preserves JSON authorization responses", async () => {
    const forwarded: string[] = [];
    const upstream = createHttpServer((request, response) => {
      forwarded.push(request.url ?? "");
      response.writeHead(401, {
        "content-type": "application/json; charset=utf-8",
      });
      response.end(JSON.stringify({ error: "unauthorized" }));
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolveListen) =>
      upstream.listen(0, "127.0.0.1", resolveListen),
    );
    const address = upstream.address();
    if (!address || typeof address === "string")
      throw new Error("Expected an ephemeral Worker test port.");
    const origin = `http://127.0.0.1:${address.port}`;

    const server = await createViteServer({
      configFile: false,
      root: resolve(process.cwd(), "apps/staff"),
      appType: "spa",
      server: {
        host: "127.0.0.1",
        port: 0,
        proxy: createLocalWorkerProxy(origin),
      },
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    viteServers.push(server);
    await server.listen();
    const viteAddress = server.httpServer?.address();
    if (!viteAddress || typeof viteAddress === "string")
      throw new Error("Expected an ephemeral Vite port.");

    for (const path of [
      "/admin/businesses?limit=1",
      "/owner/discovery",
      "/api/status",
      "/local/preview/demo",
      "/b/demo",
      "/media/media_a_b.avif",
      "/catalogs/page/current.json",
      "/sw.js",
    ]) {
      const response = await fetch(
        `http://127.0.0.1:${viteAddress.port}${path}`,
        path === "/owner/discovery"
          ? { headers: { accept: "application/json" } }
          : undefined,
      );
      expect(response.status).toBe(401);
      expect(response.headers.get("content-type")).toContain(
        "application/json",
      );
      expect(await response.json()).toEqual({ error: "unauthorized" });
    }

    const ownerNavigation = await fetch(
      `http://127.0.0.1:${viteAddress.port}/owner/businesses/demo/pages/page/overview`,
      { headers: { accept: "text/html" } },
    );
    expect(ownerNavigation.status).toBe(200);
    expect(ownerNavigation.headers.get("content-type")).toContain("text/html");

    const viteModule = await fetch(
      `http://127.0.0.1:${viteAddress.port}/api.ts`,
      { headers: { accept: "text/javascript" } },
    );
    expect(viteModule.status).toBe(404);

    expect(forwarded).toEqual([
      "/admin/businesses?limit=1",
      "/owner/discovery",
      "/api/status",
      "/local/preview/demo",
      "/b/demo",
      "/media/media_a_b.avif",
      "/catalogs/page/current.json",
      "/sw.js",
    ]);
    // A Vite path that only starts like a static-host path stays with Vite.
    await fetch(`http://127.0.0.1:${viteAddress.port}/sw.jsx`);
    expect(forwarded).not.toContain("/sw.jsx");
  });

  it("sends both owner page previews (Edit and ?view=customer) to the Worker and other owner page loads to the owner app", async () => {
    const forwarded: string[] = [];
    const upstream = createHttpServer((request, response) => {
      forwarded.push(request.url ?? "");
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end("<!doctype html><title>worker preview</title>");
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolveListen) => upstream.listen(0, "127.0.0.1", resolveListen));
    const address = upstream.address();
    if (!address || typeof address === "string") throw new Error("Expected an ephemeral Worker test port.");
    const server = await createViteServer({
      configFile: false,
      root: resolve(process.cwd(), "apps/owner"),
      appType: "spa",
      server: { host: "127.0.0.1", port: 0, proxy: createLocalWorkerProxy(`http://127.0.0.1:${address.port}`) },
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    viteServers.push(server);
    await server.listen();
    const viteAddress = server.httpServer?.address();
    if (!viteAddress || typeof viteAddress === "string") throw new Error("Expected an ephemeral Vite port.");
    const page = (path: string) => fetch(`http://127.0.0.1:${viteAddress.port}${path}`, { headers: { accept: "text/html" } });

    const pages = "/owner/businesses/demo/pages/page";
    for (const path of [`${pages}/preview`, `${pages}/preview?view=customer`]) {
      const response = await page(path);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain("worker preview");
    }
    const appPage = await page(`${pages}/overview?tab=pages`);
    expect(appPage.status).toBe(200);
    expect(await appPage.text()).not.toContain("worker preview");
    // A query that only mentions the preview is still an owner-app page.
    expect(await (await page(`${pages}/overview?next=/preview`)).text()).not.toContain("worker preview");
    expect(forwarded).toEqual([`${pages}/preview`, `${pages}/preview?view=customer`]);
  });

  it("answers a page load in the site colour while the Worker is not answering, and leaves other requests to Vite", async () => {
    // A port that was open and is closed again: nothing answers there, as while wrangler reloads the Worker.
    const closed = createHttpServer();
    await new Promise<void>((resolveListen) => closed.listen(0, "127.0.0.1", resolveListen));
    const closedAddress = closed.address();
    if (!closedAddress || typeof closedAddress === "string") throw new Error("Expected an ephemeral port.");
    await new Promise<void>((resolveClose) => closed.close(() => resolveClose()));

    const server = await createViteServer({
      configFile: false,
      root: resolve(process.cwd(), "apps/staff"),
      appType: "spa",
      logLevel: "silent",
      server: { host: "127.0.0.1", port: 0, proxy: createLocalWorkerProxy(`http://127.0.0.1:${closedAddress.port}`) },
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    viteServers.push(server);
    await server.listen();
    const viteAddress = server.httpServer?.address();
    if (!viteAddress || typeof viteAddress === "string") throw new Error("Expected an ephemeral Vite port.");

    const page = await fetch(`http://127.0.0.1:${viteAddress.port}/local/preview/site`, { headers: { accept: "text/html" } });
    expect(page.status).toBe(503);
    expect(page.headers.get("content-type")).toContain("text/html");
    const html = await page.text();
    expect(html).toBe(workerRestartPage);
    expect(html).toContain(`<html style="background-color:${sitePageColor}">`);
    expect(html).toContain('<meta http-equiv="refresh" content="1">');

    const data = await fetch(`http://127.0.0.1:${viteAddress.port}/api/status`, { headers: { accept: "application/json" } });
    expect(data.status).toBe(500);
  });

  it("leaves a response that is already under way, and a non-page request, alone", () => {
    const calls: string[] = [];
    const response = (headersSent: boolean) => ({
      headersSent, writableEnded: false,
      writeHead: () => { calls.push("writeHead"); },
      end: () => { calls.push("end"); },
    });
    answerPageLoadsWhileWorkerRestarts(new Error("reset"), { method: "GET", headers: { accept: "text/html" } }, response(true));
    answerPageLoadsWhileWorkerRestarts(new Error("reset"), { method: "POST", headers: { accept: "text/html" } }, response(false));
    answerPageLoadsWhileWorkerRestarts(new Error("reset"), { method: "GET", headers: { accept: "*/*" } }, response(false));
    answerPageLoadsWhileWorkerRestarts(new Error("reset"), { method: "GET", headers: { accept: "text/html" } }, {});
    expect(calls).toEqual([]);
    answerPageLoadsWhileWorkerRestarts(new Error("reset"), { method: "GET", headers: { accept: "text/html" } }, response(false));
    expect(calls).toEqual(["writeHead", "end"]);
  });

  it("accepts only an explicit loopback HTTP worker origin", () => {
    expect(resolveLocalWorkerOrigin(undefined)).toBe("http://127.0.0.1:8787");
    expect(resolveLocalWorkerOrigin("http://localhost:8788")).toBe(
      "http://localhost:8788",
    );
    expect(() =>
      resolveLocalWorkerOrigin("https://worker.example.test"),
    ).toThrow(/localhost/);
    expect(() =>
      resolveLocalWorkerOrigin("http://localhost:8787/prefix"),
    ).toThrow(/localhost/);
    expect(resolveLocalWorkerOrigin("http://127.0.0.1:8789")).toBe(
      "http://127.0.0.1:8789",
    );
    expect(Object.values(createLocalWorkerProxy("http://127.0.0.1:8789"))
      .every((proxy) => proxy.target === "http://127.0.0.1:8789")).toBe(true);
  });
});
