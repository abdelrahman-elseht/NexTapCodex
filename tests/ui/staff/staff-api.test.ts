import { afterEach, describe, expect, it, vi } from "vitest";
import { staffApi } from "@/apps/staff/features/staff-api";

describe("staff API boundary", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("searches only the staff business directory endpoint and URL-encodes search terms", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { businesses: [] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);

    await staffApi.listBusinesses("cafe & bakery");

    expect(fetcher).toHaveBeenCalledOnce();
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("/admin/businesses?search=cafe+%26+bakery&limit=100");
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: "GET", credentials: "same-origin" });
  });

  it("rejects the Vite SPA fallback instead of treating it as an empty directory", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("<!doctype html><html><body><div id=\"root\"></div></body></html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    }));
    vi.stubGlobal("fetch", fetcher);

    await expect(staffApi.listBusinesses("")).rejects.toMatchObject({
      name: "ApiRequestError",
      status: 502,
      code: "invalid_response",
      message: expect.stringContaining("invalid business directory response"),
    });
  });

  it("rejects malformed business records before they reach directory rendering", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { businesses: [{ businessId: "biz-synthetic" }] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);

    await expect(staffApi.listBusinesses("")).rejects.toMatchObject({ code: "invalid_response", status: 502 });
  });

  it("preserves Cloudflare Access denial instead of labeling it malformed data", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: "unauthorized", message: "Authentication required" } }), { status: 401 }));
    vi.stubGlobal("fetch", fetcher);

    await expect(staffApi.listBusinesses("")).rejects.toMatchObject({ name: "ApiRequestError", status: 401, code: "unauthorized" });
  });

  it("preserves the request ID when staff access is denied", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: "forbidden", message: "No grant" } }), {
      status: 403,
      headers: { "x-request-id": "req-synthetic-denied" },
    }));
    vi.stubGlobal("fetch", fetcher);

    await expect(staffApi.brand("biz-synthetic")).rejects.toMatchObject({
      name: "ApiRequestError",
      status: 403,
      requestId: "req-synthetic-denied",
    });
  });

  it("loads the local action report for the selected inclusive UTC range", async () => {
    const report = { scope: "business-only-legacy", views: "cloudflare-web-analytics", actions: [{ utcDay: "2026-12-01", whatsapp: 2, phone: 1, directions: 0 }] } as const;
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: report }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);

    await expect(staffApi.analytics("biz/synthetic", "2026-12-01", "2026-12-07")).resolves.toEqual(report);
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("/admin/businesses/biz%2Fsynthetic/analytics?fromUtcDay=2026-12-01&throughUtcDay=2026-12-07");
  });

  it("binds page requests to the selected business and page IDs", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { id: "page/synthetic" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);

    await staffApi.page("biz one", "page/synthetic");

    expect(String(fetcher.mock.calls[0]?.[0])).toContain("/admin/businesses/biz%20one/pages/page%2Fsynthetic");
  });

  it("reads branch timezone from the dedicated branch endpoint", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { branches: [{ pageId: "branch-1", timezone: "Africa/Cairo", draftRevision: 4 }] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);

    const result = await staffApi.branches("biz-synthetic");

    expect(String(fetcher.mock.calls[0]?.[0])).toContain("/admin/businesses/biz-synthetic/branches");
    expect(result.data.branches[0]).toMatchObject({ pageId: "branch-1", timezone: "Africa/Cairo", draftRevision: 4 });
  });

  it("queries staff card inventory with state, page and opaque cursor filters", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { cards: [], nextAfter: null } }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);

    await staffApi.staffCards("biz-synthetic", { search: "SN-42", state: "inactive", pageId: "main-page", after: "cursor/next" });

    expect(String(fetcher.mock.calls[0]?.[0])).toContain("/admin/businesses/biz-synthetic/cards?");
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("search=SN-42");
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("state=inactive");
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("pageId=main-page");
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("after=cursor%2Fnext");
  });

  it("loads manufacturing batches and page-scoped media through staff routes", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { batches: [], assets: [] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);

    await staffApi.manufacturingBatches("biz-synthetic", "BATCH-1");
    await staffApi.media("biz-synthetic", "page-1", "asset-id");

    expect(String(fetcher.mock.calls[0]?.[0])).toContain("/admin/businesses/biz-synthetic/manufacturing/batches?search=BATCH-1");
    expect(String(fetcher.mock.calls[1]?.[0])).toContain("/admin/businesses/biz-synthetic/pages/page-1/media?search=asset-id");
  });

  it("searches media across the selected business and returns each asset's owning page", async () => {
    const asset = { id: "media-1", pageId: "branch-1", pageTitle: "Branch One", pageSlug: "branch-one", pageKind: "branch", mediaRole: "original", referencesCount: 2 };
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { assets: [asset] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);

    const result = await staffApi.businessMedia("biz-synthetic", "Branch One");

    expect(String(fetcher.mock.calls[0]?.[0])).toContain("/admin/businesses/biz-synthetic/media?search=Branch+One&limit=100");
    expect(result.data.assets[0]).toMatchObject({ id: "media-1", pageId: "branch-1", pageTitle: "Branch One", referencesCount: 2 });
  });

  it("creates a main page with its registered template and cancels schedules with revisions", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { pageId: "main-page" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);

    await staffApi.createMainPage("biz-synthetic", {
      pageId: "main-page", title: "Synthetic Profile", slug: "synthetic-profile", language: "en",
      templateId: "profile-default", initialProfile: { businessName: "Synthetic" }, timezone: "Africa/Cairo",
    });
    await staffApi.cancelSchedule("biz-synthetic", "main-page", "schedule-1", {
      expectedRevision: 3, expectedGeneration: 2, idempotencyKey: "cancel-key",
    });

    expect(String(fetcher.mock.calls[0]?.[0])).toContain("/admin/businesses/biz-synthetic/pages");
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ templateId: "profile-default", timezone: "Africa/Cairo" });
    expect(String(fetcher.mock.calls[1]?.[0])).toContain("/pages/main-page/schedules/schedule-1/cancel");
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toMatchObject({ expectedRevision: 3, expectedGeneration: 2, idempotencyKey: "cancel-key" });
  });

  it("issues an owner invitation through the staff route with revision and idempotency headers", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { invitationId: "invite-1", grantRevision: 2, expiresAt: "2026-12-12T00:00:00.000Z", deliveryStatus: "sent" } }), { status: 201 }));
    vi.stubGlobal("fetch", fetcher);

    await staffApi.issueOwnerInvitation("biz/synthetic", { email: "owner@example.test", expectedGrantRevision: 1, idempotencyKey: "invite-key" });

    expect(String(fetcher.mock.calls[0]?.[0])).toContain("/admin/businesses/biz%2Fsynthetic/owner-invitations");
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: "POST", credentials: "same-origin" });
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get("x-expected-grant-revision")).toBe("1");
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get("idempotency-key")).toBe("invite-key");
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({ email: "owner@example.test" });
  });

  it("creates a branch without accepting a client-generated page ID and returns the service ID", async () => {
    const response = { pageId: "page-service-generated", pageKind: "branch" };
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: response }), { status: 201 }));
    vi.stubGlobal("fetch", fetcher);

    await expect(staffApi.createBranch("biz-synthetic", { parentPageId: "main-page", title: "Branch",
      slug: "branch", language: "en", templateId: "profile-default", initialProfile: {} })).resolves.toMatchObject({ data: response });

    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
    expect(body).toEqual({ parentPageId: "main-page", title: "Branch", slug: "branch", language: "en",
      templateId: "profile-default", initialProfile: {} });
    expect(body).not.toHaveProperty("pageId");
  });
});
