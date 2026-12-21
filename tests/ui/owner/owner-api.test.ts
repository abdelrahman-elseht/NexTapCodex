// Verifies owner API revision fences update from authorized Worker response headers.
import { afterEach, describe, expect, it, vi } from "vitest";
import { ownerBusinessRequest, ownerGet, ownerPut, ownerRequest, ownerRequestErrorCode, primeOwnerFences } from "../../../apps/owner/api";
import type { OwnerAccessError } from "../../../apps/owner/api";

describe("owner API revision fences", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses current authorization revisions and updates them from the response", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ draftRevision: 4 }), {
          status: 200,
          headers: {
            "content-type": "application/json",
            "x-owner-grant-revision": "7",
            "x-owner-service-revision": "2",
            "x-owner-assignment-revision": "3",
            "x-owner-module-revision": "5",
            "x-owner-page-grant-revision": "0",
          },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ revision: 5 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetcher);

    await ownerGet("business one", "page/one", "/draft");
    await ownerPut("business one", "page/one", "/sections/profile", {
      expectedRevision: 4,
      content: {},
    });

    const first = fetcher.mock.calls[0]?.[1] as RequestInit;
    const second = fetcher.mock.calls[1]?.[1] as RequestInit;
    expect(first.headers).toMatchObject({});
    expect(new Headers(first.headers).get("x-owner-grant-revision")).toBe("1");
    expect(new Headers(second.headers).get("x-owner-grant-revision")).toBe("7");
    expect(new Headers(second.headers).get("x-owner-service-revision")).toBe(
      "2",
    );
    expect(String(fetcher.mock.calls[1]?.[0])).toContain(
      "/owner/businesses/business%20one/pages/page%2Fone/sections/profile",
    );
  });

  it("sends scoped module fences and learns them from the response", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ revision: 2 }), {
      status: 200,
      headers: { "content-type": "application/json", "x-owner-page-publish-module-revision": "9" },
    }));
    vi.stubGlobal("fetch", fetcher);

    await ownerRequest("/owner/businesses/b/pages/p/catalog/publish", { method: "POST", body: "{}" });
    await ownerRequest("/owner/businesses/b/pages/p/catalog/publish", { method: "POST", body: "{}" });

    const first = new Headers((fetcher.mock.calls[0]?.[1] as RequestInit).headers);
    const second = new Headers((fetcher.mock.calls[1]?.[1] as RequestInit).headers);
    expect(first.get("x-owner-page-publish-module-revision")).toBe("1");
    expect(first.get("x-owner-wifi-form-module-revision")).toBe("1");
    expect(second.get("x-owner-page-publish-module-revision")).toBe("9");
  });

  it("keeps authorization revisions separate for each owner module", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response("{}", { status: 200, headers: { "content-type": "application/json", "x-owner-module-revision": "5" } }))
      .mockResolvedValueOnce(new Response("{}", { status: 200, headers: { "content-type": "application/json", "x-owner-module-revision": "8" } }))
      .mockResolvedValue(new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetcher);

    await ownerGet("b", "p", "/draft");
    await ownerGet("b", "p", "/tracking/report");
    await ownerPut("b", "p", "/sections/profile", {});
    await ownerGet("b", "p", "/tracking/report");

    const headersAt = (index: number) => new Headers((fetcher.mock.calls[index]?.[1] as RequestInit).headers);
    expect(headersAt(2).get("x-owner-module-revision")).toBe("5");
    expect(headersAt(3).get("x-owner-module-revision")).toBe("8");
  });

  it.each([401, 403] as const)(
    "preserves HTTP %s so the access screen can show the right recovery step",
    async (status) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ error: "access_denied" }), {
            status,
            headers: { "content-type": "application/json" },
          }),
        ),
      );

      await expect(ownerRequest("/owner/discovery")).rejects.toMatchObject({
        name: "OwnerAccessError",
        status,
      } satisfies Partial<OwnerAccessError>);
    },
  );

  it("uses the server demo marker without sending caller identity", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ businesses: [], isLocalDemoOwner: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetcher);

    const response = await ownerRequest<{
      businesses: unknown[];
      isLocalDemoOwner: boolean;
    }>("/owner/discovery");
    const requestHeaders = new Headers(
      (fetcher.mock.calls[0]?.[1] as RequestInit).headers,
    );

    expect(response.isLocalDemoOwner).toBe(true);
    expect(requestHeaders.has("x-local-test-owner")).toBe(false);
    expect(requestHeaders.has("x-local-test-owner-email")).toBe(false);
    expect(requestHeaders.has("x-owner-email")).toBe(false);
  });

  it("fences people changes on the business revision the server sent, and retries once with fresh values after stale_revision", async () => {
    const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ collaborators: [], invitations: [] }, 200, { "x-owner-grant-revision": "3", "x-owner-business-grant-revision": "7" }))
      .mockResolvedValueOnce(json({ error: "stale_revision" }, 403))
      .mockResolvedValueOnce(json({ businesses: [{ businessId: "team-b", fences: { grantRevision: 4, serviceRevision: 2 } }] }))
      .mockResolvedValueOnce(json({ invitationId: "i1", deliveryStatus: "sent" }, 201, { "x-owner-grant-revision": "5", "x-owner-business-grant-revision": "8" }));
    vi.stubGlobal("fetch", fetcher);

    await ownerBusinessRequest("team-b", "/collaborators");
    await expect(ownerBusinessRequest("team-b", "/collaborator-invitations", { method: "POST", body: "{}" })).resolves.toMatchObject({ deliveryStatus: "sent" });

    const headersAt = (index: number) => new Headers((fetcher.mock.calls[index]?.[1] as RequestInit).headers);
    expect(headersAt(1).get("x-expected-grant-revision")).toBe("7");
    expect(headersAt(1).get("x-owner-grant-revision")).toBe("3");
    expect(String(fetcher.mock.calls[2]?.[0])).toContain("/owner/discovery");
    expect(headersAt(3).get("x-owner-grant-revision")).toBe("4");
    expect(headersAt(3).get("x-expected-grant-revision")).toBe("7");
    await ownerBusinessRequest("team-b", "/collaborators").catch(() => undefined);
    expect(headersAt(4).get("x-expected-grant-revision")).toBe("8");
  });

  it("starts discovery for a screen outside the workspace shell, so its first requests carry the business's fences and are not refused as stale (setup wizard, Dec 20)", async () => {
    const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
    // the Worker refuses a request whose grant fence is not the business's current one
    const answer = (fence: string | null | undefined) => (fence === "4" ? { status: 200, body: { ok: true } } : { status: 403, body: { error: "stale_revision" } });
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/owner/discovery")) return json({ businesses: [{ businessId: "setup-biz", fences: { grantRevision: 4, serviceRevision: 2 } }] });
      if (url.endsWith("/owner/batch")) {
        const { parts } = JSON.parse(String(init?.body)) as { parts: Array<{ path: string; headers: Record<string, string> }> };
        return json({ parts: parts.map((part) => ({ ...answer(part.headers["x-owner-grant-revision"]), headers: {} })) });
      }
      const single = answer(new Headers(init?.headers).get("x-owner-grant-revision"));
      return json(single.body, single.status);
    });
    vi.stubGlobal("fetch", fetcher);

    primeOwnerFences("setup-biz");
    await expect(Promise.all([ownerGet("setup-biz", "p1", "/draft"), ownerGet("setup-biz", "p1", "/onboarding/progress")])).resolves.toEqual([{ ok: true }, { ok: true }]);

    // discovery first, then both reads in one batch request, each with the business's fences
    expect(fetcher.mock.calls.map((call) => String(call[0]).replace(/^.*\/owner\//, "/owner/"))).toEqual(["/owner/discovery", "/owner/batch"]);
    const { parts } = JSON.parse(String((fetcher.mock.calls[1]![1] as RequestInit).body)) as { parts: Array<{ method: string; path: string }> };
    expect(parts.map((part) => [part.method, part.path])).toEqual([
      ["GET", "/owner/businesses/setup-biz/pages/p1/draft"], ["GET", "/owner/businesses/setup-biz/pages/p1/onboarding/progress"],
    ]);
    primeOwnerFences("setup-biz"); // fences known now: no second discovery
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("keeps a refusal's code, so a cancelled order's stamp never reads as a lost connection (Dec 13)", async () => {
    const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(json({ error: "order_cancelled", message: "cancelled" }, 409))
      .mockRejectedValueOnce(new TypeError("Failed to fetch")));
    const path = "/owner/businesses/b/pages/p/loyalty/orders/o/stamp";
    expect(await ownerRequest(path, { method: "POST", body: "{}" }).then(() => "ok", ownerRequestErrorCode)).toBe("order_cancelled");
    expect(await ownerRequest(path, { method: "POST", body: "{}" }).then(() => "ok", ownerRequestErrorCode)).toBe("offline");
  });

  it("says a lost connection in plain words, not the browser's \"Failed to fetch\" (job 7)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")));
    const failure = await ownerRequest("/owner/businesses/b/pages/p/draft").catch((error: Error) => error);
    expect((failure as Error).message).toBe("Couldn't reach NexTap. Check your internet connection and try again.");
  });
});
