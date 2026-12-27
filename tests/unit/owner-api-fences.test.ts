// Guards per-business discovery fences and the one-time retry for a Worker stale-revision denial.
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("owner revision fences", () => {
  it("refreshes discovery once and retries with that business's current revisions", async () => {
    const calls: Array<{ url: string; headers: Headers }> = [];
    let fencedCount = 0;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      const headers = new Headers(init?.headers);
      calls.push({ url: url.pathname, headers });
      if (url.pathname === "/owner/discovery") return Response.json({ data: { businesses: [
        { businessId: "first", fences: { grantRevision: 3, serviceRevision: 1 } },
        { businessId: "second", fences: { grantRevision: 5, serviceRevision: 2 } },
      ] } });
      fencedCount += 1;
      if (fencedCount === 1) return Response.json({ error: "stale_revision" }, { status: 403 });
      return Response.json({ data: { ok: true } });
    });

    const { ownerRequest } = await import("@/apps/owner/api");
    await expect(ownerRequest<{ ok: boolean }>("/owner/businesses/second/pages/page/wifi-form")).resolves.toEqual({ ok: true });

    const fencedCalls = calls.filter((call) => call.url.includes("/owner/businesses/"));
    expect(fencedCalls).toHaveLength(2);
    expect(fencedCalls[0]?.headers.get("x-owner-grant-revision")).toBe("1");
    expect(fencedCalls[1]?.headers.get("x-owner-grant-revision")).toBe("5");
    expect(fencedCalls[1]?.headers.get("x-owner-service-revision")).toBe("2");
    expect(calls.filter((call) => call.url === "/owner/discovery")).toHaveLength(1);
  });
});

describe("first page request waits for discovery (Dec 15 test run: GET draft 403 on each editor load)", () => {
  it("sends the editor's first request with the business's real fences, with no 403 and one shared discovery", async () => {
    const calls: Array<{ url: string; headers: Headers }> = [];
    let releaseDiscovery: () => void = () => undefined;
    const discoveryGate = new Promise<void>((resolve) => { releaseDiscovery = resolve; });
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      calls.push({ url: url.pathname, headers: new Headers(init?.headers) });
      if (url.pathname === "/owner/discovery") {
        await discoveryGate;
        return Response.json({ data: { businesses: [{ businessId: "cafe", fences: { grantRevision: 4, serviceRevision: 3 } }] } });
      }
      const headers = new Headers(init?.headers);
      if (headers.get("x-owner-grant-revision") !== "4") return Response.json({ error: "stale_revision" }, { status: 403 });
      return Response.json({ data: { revision: 1 } });
    });

    const { ownerRequest } = await import("@/apps/owner/api");
    const workspace = ownerRequest("/owner/discovery");
    const draft = ownerRequest("/owner/businesses/cafe/pages/page/draft");
    const otherScreen = ownerRequest("/owner/discovery");
    releaseDiscovery();
    await expect(draft).resolves.toEqual({ revision: 1 });
    await Promise.all([workspace, otherScreen]);

    expect(calls.map((call) => call.url)).toEqual(["/owner/discovery", "/owner/businesses/cafe/pages/page/draft"]);
    expect(calls[1]?.headers.get("x-owner-service-revision")).toBe("3");
  });
});

describe("a team member's page fence", () => {
  it("is learned per page from discovery and sent with that page's requests", async () => {
    const calls: Headers[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (url.pathname === "/owner/discovery") return Response.json({ data: { businesses: [
        { businessId: "cafe", fences: { grantRevision: 4, serviceRevision: 1, pageGrantRevisions: { main: 3, branch: 1 } } }] } });
      calls.push(new Headers(init?.headers));
      return Response.json({ data: {} });
    });
    const { ownerRequest } = await import("@/apps/owner/api");
    await ownerRequest("/owner/discovery");
    await ownerRequest("/owner/businesses/cafe/pages/main/draft");
    await ownerRequest("/owner/businesses/cafe/pages/branch/draft");
    expect(calls.map((headers) => headers.get("x-owner-page-grant-revision"))).toEqual(["3", "1"]);
  });
});
