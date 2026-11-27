import { afterEach, describe, expect, it, vi } from "vitest";
import ownerWorker from "../../workers/owner-service/src/index";
import { createPhase45PublicationFixture } from "../e2e/_helpers/phase45-publication-fixture";

const publicOrigin = "https://schedule-worker-public.phase45.local.test";
const accessTeam = "schedule-worker-access.phase45.local.test";
const accessAudience = "schedule-worker-owner-audience";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Phase 4.5 scheduled Worker publication journey", () => {
  it("keeps the prior static profile through a Pages API failure, then publishes it on the next Cron retry", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00.000Z"));
    const fixture = await createPhase45PublicationFixture();
    try {
      const { database, env, businessId, pageId, previousPublicationId } = fixture;
      const ownerSubject = "phase45-publication-owner";
      database.prepare("UPDATE business_pages SET owner_timezone='UTC' WHERE id=?").run(pageId);
      database.prepare("UPDATE owner_identities SET issuer=? WHERE subject=?").run(`https://${accessTeam}`, ownerSubject);
      database.prepare("INSERT INTO page_module_assignments (business_id,page_id,module_id,assigned,updated_by_subject,updated_at) VALUES (?,?, 'announcements',1,'phase45-publication-admin','now')")
        .run(businessId, pageId);

      const signing = await createAccessAssertion(ownerSubject, "owner@phase45.local.test");
      const pages = createPagesBoundary(fixture.visibleArtifacts.get("/b/phase45-publication-main")?.bytes);
      vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === `https://${accessTeam}/cdn-cgi/access/certs`) return Response.json({ keys: [{ ...signing.publicKey, kid: "schedule-worker-key", kty: "RSA" }] });
        return pages.fetch(input, init);
      });

      const workerEnv = {
        ...env,
        ACCESS_TEAM_DOMAIN: accessTeam,
        ACCESS_AUD: accessAudience,
        CLOUDFLARE_PAGES_ACCOUNT_ID: "synthetic-account",
        CLOUDFLARE_PAGES_PROJECT_NAME: "synthetic-project",
        CLOUDFLARE_PAGES_API_TOKEN: "synthetic-token",
        NEXTAP_PUBLIC_ORIGIN: publicOrigin,
      } as never;
      const authHeaders = { "cf-access-jwt-assertion": signing.assertion, "content-type": "application/json" };
      const scheduleResponse = await ownerWorker.fetch(new Request(`https://owner.phase45.local.test/owner/pages/${pageId}/schedules`, {
        method: "POST",
        headers: { ...authHeaders, "idempotency-key": "schedule-worker-create" },
        body: JSON.stringify({
          businessId,
          expectedRevisions: { draft: 0, page: 0, grant: 0, assignment: 0 },
          expectedScheduleRevision: 0,
          expectedGeneration: 0,
          schedule: {
            type: "announcement",
            allDay: false,
            startsLocal: "2026-11-20T12:00",
            endsLocal: "2026-11-20T13:00",
            payload: { title: "Scheduled announcement recovery" },
          },
        }),
      }), workerEnv);
      expect(scheduleResponse.status, JSON.stringify(await scheduleResponse.clone().json())).toBe(201);
      const { scheduleId, generation, revision } = await scheduleResponse.json() as { scheduleId: string; generation: number; revision: number };

      const acceptedResponse = await ownerWorker.fetch(new Request(`https://owner.phase45.local.test/owner/pages/${pageId}/schedules/${scheduleId}/publish`, {
        method: "POST",
        headers: { ...authHeaders, "idempotency-key": "schedule-worker-publish" },
        body: JSON.stringify({
          businessId,
          expectedRevisions: { draft: 0, page: 0, grant: 0, assignment: 0 },
          expectedScheduleRevision: revision,
          expectedGeneration: generation + 1,
        }),
      }), workerEnv);
      expect(acceptedResponse.status, JSON.stringify(await acceptedResponse.clone().json())).toBe(201);

      const priorVisitorResponse = await pages.publicVisitor();
      expect(priorVisitorResponse.status).toBe(200);
      const priorVisitorBody = new Uint8Array(await priorVisitorResponse.arrayBuffer());

      await ownerWorker.scheduled(cronController("2026-11-20T12:00:00.000Z"), workerEnv);

      expect(pages.failedUploadTokenRequests).toBe(1);
      expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId))
        .toEqual({ published_publication_id: previousPublicationId });
      const failedAttemptVisitorBody = new Uint8Array(await (await pages.publicVisitor()).arrayBuffer());
      expect(failedAttemptVisitorBody).toEqual(priorVisitorBody);
      expect(database.prepare("SELECT state,attempt_count FROM page_schedule_work WHERE schedule_id=? AND transition='start'").get(scheduleId))
        .toEqual({ state: "pending", attempt_count: 1 });

      await ownerWorker.scheduled(cronController("2026-11-20T12:01:00.000Z"), workerEnv);

      expect(database.prepare("SELECT published_publication_id FROM business_pages WHERE id=?").get(pageId)?.published_publication_id)
        .not.toBe(previousPublicationId);
      expect(database.prepare("SELECT state FROM page_schedule_work WHERE schedule_id=? AND transition='start'").get(scheduleId))
        .toEqual({ state: "complete" });
      const visitorResponse = await pages.publicVisitor();
      expect(visitorResponse.status).toBe(200);
      expect(visitorResponse.headers.get("content-type")).toBe("text/html; charset=utf-8");
      const retriedVisitorBody = new Uint8Array(await visitorResponse.arrayBuffer());
      expect(retriedVisitorBody).not.toEqual(priorVisitorBody);
      expect(new TextDecoder().decode(retriedVisitorBody)).toContain("Scheduled announcement recovery");
      expect(pages.productionDeploymentCount).toBe(1);
    } finally {
      fixture.close();
    }
  });
});

function cronController(instant: string) {
  return { cron: "* * * * *", scheduledTime: Date.parse(instant), noRetry() {} };
}

async function createAccessAssertion(subject: string, email: string) {
  const keyPair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const publicKey = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const header = encodeBase64Url(JSON.stringify({ alg: "RS256", kid: "schedule-worker-key" }));
  const payload = encodeBase64Url(JSON.stringify({
    iss: `https://${accessTeam}`,
    sub: subject,
    aud: accessAudience,
    exp: Math.floor(Date.now() / 1000) + 300,
    email,
  }));
  const signedContent = `${header}.${payload}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keyPair.privateKey, new TextEncoder().encode(signedContent));
  return { assertion: `${signedContent}.${encodeBase64Url(signature)}`, publicKey };
}

function encodeBase64Url(value: string | ArrayBuffer): string {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
  return btoa(String.fromCharCode(...bytes)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function createPagesBoundary(initialHtml?: Uint8Array) {
  type Asset = { bytes: Uint8Array; contentType: string };
  type Deployment = { id: string; phase: "preview" | "production"; commitMessage: string; routes: Map<string, Asset> };
  const uploadedAssets = new Map<string, Asset>();
  const deployments = new Map<string, Deployment>();
  const publicRoutes = new Map<string, Asset>();
  let failedUploadTokenRequests = 0;
  let productionDeploymentCount = 0;
  let uploadTokenFailurePending = true;

  if (initialHtml) publicRoutes.set("/pages/phase45-publication-main", { bytes: initialHtml, contentType: "text/html; charset=utf-8" });

  return {
    get failedUploadTokenRequests() { return failedUploadTokenRequests; },
    get productionDeploymentCount() { return productionDeploymentCount; },
    async publicVisitor(): Promise<Response> {
      const asset = publicRoutes.get("/pages/phase45-publication-main");
      if (!asset) return new Response("Not found", { status: 404 });
      return staticResponse(asset);
    },
    async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const url = new URL(String(input));
      const path = url.pathname;
      if (url.origin === publicOrigin) return visitorRoute(path, publicRoutes);
      if (url.hostname.endsWith(".pages.dev")) {
        const deployment = deployments.get(url.hostname.slice(0, -".pages.dev".length));
        return deployment ? visitorRoute(path, deployment.routes) : new Response("Not found", { status: 404 });
      }
      if (url.origin !== "https://api.cloudflare.com") throw new Error(`unexpected_owner_worker_fetch:${url.origin}${path}`);
      if (path.endsWith("/pages/projects/synthetic-project")) return cloudflareResult({ production_branch: "main" });
      if (path.endsWith("/deployments") && url.searchParams.has("env") && init?.method !== "POST") {
        return Response.json({ success: true, result: [...deployments.values()].map((deployment) => ({
          id: deployment.id,
          url: `https://${deployment.id}.pages.dev`,
          deployment_trigger: { metadata: { commit_message: deployment.commitMessage } },
        })), result_info: { page: 1, per_page: 20, total_pages: 1 } });
      }
      if (path.endsWith("/upload-token")) {
        if (uploadTokenFailurePending) {
          uploadTokenFailurePending = false;
          failedUploadTokenRequests += 1;
          return cloudflareResult({}, 503, false);
        }
        return cloudflareResult({ jwt: "synthetic-upload-token" });
      }
      if (path.endsWith("/pages/assets/check-missing")) {
        const body = JSON.parse(String(init?.body)) as { hashes: string[] };
        return cloudflareResult(body.hashes);
      }
      if (path.endsWith("/pages/assets/upload")) {
        const assets = JSON.parse(String(init?.body)) as Array<{ key: string; value: string; metadata: { contentType: string } }>;
        for (const asset of assets) uploadedAssets.set(asset.key, { bytes: decodeBase64(asset.value), contentType: asset.metadata.contentType });
        return cloudflareResult({});
      }
      if (path.endsWith("/pages/assets/upsert-hashes")) return cloudflareResult({});
      if (path.endsWith("/deployments") && init?.method === "POST") {
        const form = init.body as FormData;
        const commitMessage = String(form.get("commit_message"));
        const phase = form.has("branch") ? "preview" : "production";
        const id = `schedule-${phase}-${deployments.size + 1}`;
        const manifest = JSON.parse(String(form.get("manifest"))) as Record<string, string>;
        const routes = new Map<string, Asset>();
        for (const [assetPath, hash] of Object.entries(manifest)) {
          const asset = uploadedAssets.get(hash);
          if (asset) routes.set(assetPath, asset);
        }
        const redirectMap = new Map<string, string>();
        const redirectBytes = await form.get("_redirects");
        if (redirectBytes instanceof Blob) {
          for (const line of (await redirectBytes.text()).trim().split("\n")) {
            const [from, to] = line.split(/\s+/);
            if (from && to) redirectMap.set(from, to);
          }
        }
        const deploymentRoutes = new Map(routes);
        for (const [from, to] of redirectMap) {
          const asset = routes.get(to);
          if (asset) deploymentRoutes.set(from, asset);
        }
        deployments.set(id, { id, phase, commitMessage, routes: deploymentRoutes });
        if (phase === "production") {
          productionDeploymentCount += 1;
          for (const [route, asset] of deploymentRoutes) publicRoutes.set(route, asset);
        }
        return cloudflareResult({ id, url: `https://${id}.pages.dev`, environment: phase });
      }
      const deploymentId = path.match(/\/deployments\/([^/]+)$/)?.[1];
      if (deploymentId) {
        const deployment = deployments.get(deploymentId);
        if (!deployment) return cloudflareResult({}, 404, false);
        return cloudflareResult({ id: deployment.id, url: `https://${deployment.id}.pages.dev`, environment: deployment.phase, latest_stage: { status: "success" } });
      }
      throw new Error(`unexpected_pages_api_request:${path}`);
    },
  };
}

function visitorRoute(path: string, routes: Map<string, { bytes: Uint8Array; contentType: string }>): Response {
  const route = path === "/b/phase45-publication-main" ? "/pages/phase45-publication-main" : path;
  const asset = routes.get(route);
  return asset ? staticResponse(asset) : new Response("Not found", { status: 404 });
}

function staticResponse(asset: { bytes: Uint8Array; contentType: string }): Response {
  const body = new ArrayBuffer(asset.bytes.byteLength);
  new Uint8Array(body).set(asset.bytes);
  return new Response(body, { headers: {
    "content-type": asset.contentType,
    "cache-control": "public, max-age=0, must-revalidate",
  } });
}

function cloudflareResult(result: unknown, status = 200, success = true): Response {
  return Response.json({ success, result }, { status });
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
