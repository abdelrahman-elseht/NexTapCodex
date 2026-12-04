import { describe, expect, it } from "vitest";
import { Ga4DataApiProvider, isValidReportRequest } from "../../workers/phase1-foundation/src/domain/ga4-analytics-provider";

const body = { businessId: "business-a", pageId: "branch-a", fromUtcDay: "2026-11-01", throughUtcDay: "2026-11-30", actions: ["phone"], productIds: ["item-a"] };
const fakeServiceAccount = JSON.stringify({ type: "service_account", client_email: "synthetic@example.test", private_key: "synthetic-key" });

describe("private GA4 Data API provider", () => {
  it("validates bounded server-authorized report scope", () => {
    expect(isValidReportRequest(body)).toBe(true);
    expect(isValidReportRequest({ ...body, throughUtcDay: "2027-01-01" })).toBe(false);
    expect(isValidReportRequest({ ...body, productIds: ["item-a", "item-a"] })).toBe(false);
    expect(isValidReportRequest({ ...body, pageId: "../other" })).toBe(false);
  });

  it("keeps provider reports unavailable while GA4 fields and item quantity remain unverified", async () => {
    let calls = 0;
    const provider = Ga4DataApiProvider.fromProtectedConfig({ propertyId: "123456", serviceAccountJson: fakeServiceAccount, fetch: async () => { calls++; return Response.json({ access_token: "synthetic" }); } });
    expect(provider).not.toBeNull();
    const response = await provider!.handle(new Request("https://ga4-reports.internal/v1/page-report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable" });
    expect(calls).toBe(0);
  });

  it("rejects absent or malformed protected service credentials", () => {
    expect(Ga4DataApiProvider.fromProtectedConfig({ propertyId: "123", serviceAccountJson: "{}" })).toBeNull();
    expect(Ga4DataApiProvider.fromProtectedConfig({ propertyId: "not-a-property", serviceAccountJson: fakeServiceAccount })).toBeNull();
  });
});
