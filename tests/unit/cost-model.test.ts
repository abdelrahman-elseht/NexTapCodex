import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  budgetProblems, classify, errorProblems, formatReport, kvMeter, logEvents, logSamplingNotices, monthScale, r2Class,
  summarize, UNSPLIT,
} from "../../scripts/ops/cost-model.mjs";

type Meter = { total: number; free: number; cost: number };
type Summary = { meters: Record<string, Meter>; envs: Record<string, { billShare: number; listCost: number }>; usageCost: number; bill: number };
type Errors = { byEnv: Record<string, { requests: number; errors: number }>; problems: string[] };

const config = JSON.parse(readFileSync(new URL("../../infra/cloudflare/cost-environments.json", import.meta.url), "utf8"));

describe("cost check environments", () => {
  it("puts each resource in its environment and keeps staging and production apart", () => {
    expect(classify("nextap-staging-owner", config)).toBe("staging");
    expect(classify("nextap-staging-app-private-media", config)).toBe("staging");
    expect(classify("nextap-production-owner", config)).toBe("production");
    expect(classify("nextap-prod-app", config)).toBe("production");
    expect(classify("nextap-public-demo-staff", config)).toBe("demo");
    expect(classify("nextap-costlab-run1", config)).toBe("cost lab");
    // Older test rounds that only share a prefix are not staging.
    expect(classify("nextap-staging-core", config)).toBe("other");
    expect(classify("nextap-owner-staging", config)).toBe("other");
    expect(classify("@account", config)).toBe(UNSPLIT);
  });

  it("sorts R2 and KV operations into billed classes", () => {
    expect(r2Class("PutObject")).toBe("r2ClassA");
    expect(r2Class("GetObject")).toBe("r2ClassB");
    expect(r2Class("DeleteObject")).toBeNull();
    expect(kvMeter("read")).toBe("kvReads");
    expect(kvMeter("write")).toBe("kvWrites");
    expect(kvMeter("list")).toBe("kvLists");
  });
});

describe("cost projection", () => {
  it("projects counts to month end, keeps stored sizes as they are, and splits the bill by use", () => {
    expect(monthScale(new Date(Date.UTC(2026, 11, 16)))).toBeCloseTo(31 / 15);
    const s = summarize(
      [
        { meter: "workersRequests", resource: "nextap-staging-owner", value: 6e6 },
        { meter: "workersRequests", resource: "nextap-production-owner", value: 4e6 },
        { meter: "d1StorageGB", resource: "nextap-staging-app", value: 6 },
        { meter: "logsIngestGB", resource: "nextap-production-owner", value: 30 },
      ],
      { scale: 2, config },
    ) as unknown as Summary;
    expect(s.meters.workersRequests?.total).toBe(20e6);
    expect(s.meters.workersRequests?.cost).toBeCloseTo(3);
    expect(s.meters.d1StorageGB?.total).toBe(6);
    expect(s.meters.d1StorageGB?.cost).toBeCloseTo(0.75);
    expect(s.meters.logsIngestGB?.cost).toBeCloseTo(10 * 0.25);
    expect(s.meters.logsStorageGBMonth?.total).toBeCloseTo(60 * 7 / 30);
    expect(s.envs.staging?.billShare).toBeCloseTo(3 * 0.6 + 0.75);
    // Logs kept: 60 GB x 7/30 = 14 GB-month, 4 over the free 10, at $0.10.
    expect(s.envs.production?.billShare).toBeCloseTo(3 * 0.4 + 2.5 + 0.4);
    expect(s.bill).toBeCloseTo(5 + 3 + 0.75 + 2.5 + 0.4);
    const report = formatReport(s, config, ["durableObjectsPeriodicGroups.rowsRead"]);
    expect(report).toMatch(/\n {2}staging: /);
    expect(report).toMatch(/\n {2}production: /);
    expect(report).toContain("not counted");
  });

  it("flags the account budget and a single environment that runs away", () => {
    const s = summarize([{ meter: "d1RowsWritten", resource: "nextap-staging-app", value: 40e6 }], { scale: 1, config });
    // 40M writes is inside the free 50M, so the bill is fine, but staging alone used $40 at list price.
    expect(s.bill).toBe(5);
    const problems = budgetProblems(s, config);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^staging:/);
    const big = summarize([{ meter: "d1RowsWritten", resource: "nextap-public-demo", value: 100e6 }], { scale: 1, config });
    expect(budgetProblems(big, config).some((p) => p.startsWith("Projected Cloudflare bill"))).toBe(true);
  });
});

describe("error alarm", () => {
  it("fires for staging or production only, past the error floor and rate", () => {
    const rows = [
      { resource: "nextap-staging-staff", requests: 100, errors: 9 },
      { resource: "nextap-staging-owner", requests: 100, errors: 3 },
      { resource: "nextap-public-demo-owner", requests: 100, errors: 50 },
      { resource: "nextap-production-owner", requests: 10_000, errors: 20 },
    ];
    const { byEnv, problems } = errorProblems(rows, config) as unknown as Errors;
    expect(byEnv.staging?.errors).toBe(12);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^staging: 12 errors in 200 requests.*most from nextap-staging-staff/);
  });
});

describe("logs estimate", () => {
  it("counts logs only when they are on, at the sampling rate, and warns about full logs on staging", () => {
    const full = { observability: { enabled: true } };
    const sampled = { observability: { enabled: true, logs: { head_sampling_rate: 0.01 } } };
    expect(logEvents(full, 1000, config)).toBe(2000);
    expect(logEvents(sampled, 1000, config)).toBe(20);
    expect(logEvents({ observability: { enabled: false } }, 1000, config)).toBe(0);
    const notes = logSamplingNotices({ "nextap-staging-owner": full, "nextap-public-demo-owner": full, "nextap-staging-staff": sampled }, config);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/^nextap-staging-owner \(staging\)/);
  });
});
