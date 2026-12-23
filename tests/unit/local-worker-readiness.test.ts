/** Verifies owner startup waits for both Worker health and local staff authentication. */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { waitForAuthenticatedLocalWorker } from "@/scripts/local-worker-readiness.mjs";

const servers: ReturnType<typeof createServer>[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolveClose, reject) =>
    server.close((error) => error ? reject(error) : resolveClose()))));
});

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

async function serve(handler: Handler) {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected an ephemeral test port.");
  return `http://127.0.0.1:${address.port}`;
}

describe("local Worker readiness", () => {
  it("waits through health warmup and requires the authenticated staff route", async () => {
    let healthChecks = 0;
    const origin = await serve((request, response) => {
      if (request.url === "/health") {
        healthChecks += 1;
        response.writeHead(healthChecks === 1 ? 503 : 200).end();
        return;
      }
      if (request.url === "/admin/businesses" && request.headers["x-local-test-staff"] === "test-admin") {
        response.writeHead(200).end();
        return;
      }
      response.writeHead(401).end();
    });

    await expect(waitForAuthenticatedLocalWorker(origin, { intervalMs: 1 })).resolves.toBeUndefined();
    expect(healthChecks).toBeGreaterThan(1);
  });

  it("does not accept a Worker that rejects the local staff identity", async () => {
    const origin = await serve((request, response) => {
      response.writeHead(request.url === "/health" ? 200 : 401).end();
    });

    await expect(waitForAuthenticatedLocalWorker(origin, { timeoutMs: 10, intervalMs: 1 }))
      .rejects.toThrow(/authenticated staff probe returned HTTP 401/);
  });
});
