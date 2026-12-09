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
