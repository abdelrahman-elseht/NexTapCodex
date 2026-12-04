import { describe, expect, it } from "vitest";
import type { Fetcher } from "@cloudflare/workers-types";
import { getPageAnalyticsReport } from "../../workers/phase1-foundation/src/domain/analytics";

const scope = { businessId: "business-a", pageId: "branch-a", fromUtcDay: "2026-11-01", throughUtcDay: "2026-11-30",
  actions: ["phone"], productIds: ["item-a"] };
const fake = (respond: (request: Request) => Response | Promise<Response>): Fetcher => ({
  fetch: async (input: RequestInfo | URL, init?: RequestInit) => await respond(new Request(input, init)),
} as unknown as Fetcher);

describe("page-scoped GA4 report adapter boundary", () => {
  it("sends only authorized page scope and tracked IDs to the private service binding", async () => {
    let body: Record<string, unknown> | undefined;
    const result = await getPageAnalyticsReport(fake(async (request) => {
      body = await request.json() as Record<string, unknown>;
      return Response.json({ status: "available", complete: true, actions: [{ action: "phone", count: 2 }],
        products: [{ productId: "item-a", count: 3 }] });
    }), scope);
    expect(result).toEqual({ status: "available", report: { status: "available", complete: true,
      actions: [{ action: "phone", count: 2 }], products: [{ productId: "item-a", count: 3 }] } });
    expect(body).toEqual({ businessId: "business-a", pageId: "branch-a", fromUtcDay: "2026-11-01",
      throughUtcDay: "2026-11-30", actions: ["phone"], productIds: ["item-a"] });
  });

  it("returns unavailable instead of plausible zeros for incomplete, unscoped, or failed reports", async () => {
    const partial = await getPageAnalyticsReport(fake(async () => Response.json({ status: "available", complete: false,
      actions: [], products: [] })), scope);
    const otherPage = await getPageAnalyticsReport(fake(async () => Response.json({ status: "available", complete: true,
      actions: [{ action: "directions", count: 4 }], products: [] })), scope);
    const failed = await getPageAnalyticsReport(fake(async () => new Response("down", { status: 503 })), scope);
    expect(partial).toEqual({ status: "unavailable" });
    expect(otherPage).toEqual({ status: "unavailable" });
    expect(failed).toEqual({ status: "unavailable" });
  });
});
