import { describe, expect, it } from "vitest";
import { alarms, environmentOf, kvMeter, monthCost, projectMonth, r2Class } from "../../scripts/release/cost-prices.mjs";

// The arithmetic of the daily cost check (scripts/release/cost-check.mjs), which itself needs Cloudflare to run.
describe("daily cost check arithmetic", () => {
  it("splits resources into environments by name", () => {
    expect(environmentOf("nextap-production-staff")).toBe("production");
    expect(environmentOf("nextap-staging-app")).toBe("staging");
    expect(environmentOf("nextap-public-demo-cache")).toBe("demo");
    expect(environmentOf("nextap-costlab")).toBe("other");
    expect(environmentOf(undefined)).toBe("other");
  });

  it("costs only the plan fee while every meter is inside its included amount", () => {
    const cost = monthCost({ workerRequests: 9e6, d1RowsWritten: 49e6, r2StorageGb: 3 });
    expect(cost.total).toBe(5);
  });

  it("rounds billable use up to the next million or GB, as Cloudflare does", () => {
    const cost = monthCost({ workerRequests: 10e6 + 1, d1RowsWritten: 52.5e6, d1StorageGb: 5.2 });
    // 1 extra million requests $0.30 + 3 million rows written $3 + 1 GB $0.75 + plan $5
    expect(cost.total).toBe(9.05);
  });

  it("keeps Analytics Engine at $0 until Cloudflare bills it", () => {
    expect(monthCost({ aePoints: 50e6 }).total).toBe(5);
    expect(monthCost({ aePoints: 50e6 }, { billAnalyticsEngine: true }).total).toBe(15);
  });

  it("projects sums to 30 days but keeps storage levels", () => {
    const p = projectMonth({ workerRequests: 1e6, r2StorageGb: 2 }, 10);
    expect(p.workerRequests).toBe(3e6);
    expect(p.r2StorageGb).toBe(2);
  });

  it("warns on the budget, a meter near its included amount, and a meter it could not read", () => {
    const projected = { workerRequests: 9e6, d1RowsWritten: 200e6 };
    const cost = monthCost(projected);
    const found = alarms({ projected, cost, budgetUsd: 100, shareLimit: 0.8, unread: ["meter x"] });
    expect(found.some((a) => a.startsWith("Worker requests: 90%"))).toBe(true);
    expect(found.some((a) => a.startsWith("D1 rows written: 400%"))).toBe(true);
    expect(found).toContain("could not read: meter x");
    expect(alarms({ projected, cost, budgetUsd: 1000, shareLimit: 0.8, unread: [] }).some((a) => a.includes("budget"))).toBe(false);
    expect(alarms({ projected, cost, budgetUsd: 20, shareLimit: 5, unread: [] })[0]).toContain("over the $20 budget");
  });

  it("sorts R2 and KV operations into their billing classes", () => {
    expect(r2Class("PutObject")).toBe("r2ClassA");
    expect(r2Class("ListObjects")).toBe("r2ClassA");
    expect(r2Class("GetObject")).toBe("r2ClassB");
    expect(r2Class("DeleteObject")).toBeNull();
    expect(kvMeter("read")).toBe("kvReads");
    expect(kvMeter("write")).toBe("kvWrites");
    expect(kvMeter("delete")).toBe("kvWrites");
  });
});
