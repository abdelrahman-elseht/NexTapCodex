import { beforeEach, describe, expect, it, vi } from "vitest";

// The cron's stop-and-resume rules, with the jobs replaced by stand-ins that spend a set number of subrequests.
const mocks = vi.hoisted(() => ({
  cost: [] as Array<number | "swallow">,
  claimed: [] as Array<{ id: string; generation: number }>,
  released: [] as string[][],
  finished: [] as Array<{ workId: string; errorCode?: string }>,
  published: [] as string[],
}));
vi.mock("../../workers/phase1-foundation/src/domain/schedules", () => ({
  staleClaimBefore: (now: string) => now,
  claimDueScheduleWork: async (db: { prepare: (sql: string) => { run: () => Promise<unknown> } }, input: { limit: number }) => {
    await db.prepare("claim").run();
    return mocks.claimed.slice(0, input.limit).map((item) => ({ ...item, scheduleId: `s-${item.id}`, transition: "start", operationId: `op-${item.id}` }));
  },
  releaseScheduleWork: async (db: { prepare: (sql: string) => { run: () => Promise<unknown> } }, items: Array<{ id: string }>) => {
    if (items.length === 0) return;
    await db.prepare("release").run();
    mocks.released.push(items.map((item) => item.id));
  },
  finishScheduleTransition: async (db: { prepare: (sql: string) => { run: () => Promise<unknown> } }, input: { workId: string; errorCode?: string }) => {
    await db.prepare("finish").run();
    mocks.finished.push({ workId: input.workId, ...(input.errorCode ? { errorCode: input.errorCode } : {}) });
  },
}));
vi.mock("../../workers/phase1-foundation/src/domain/publication", () => ({
  publishPage: async (env: { DB: { prepare: (sql: string) => { run: () => Promise<unknown> } } }, input: { scheduledTransition: { workId: string } }) => {
    const cost = mocks.cost.shift() ?? 10;
    if (cost === "swallow") {
      // Like the static refresh after activation: the refused call is caught inside and the publish still returns.
      for (;;) { try { await env.DB.prepare("write").run(); } catch { break; } }
      mocks.published.push(input.scheduledTransition.workId);
      return;
    }
    for (let call = 0; call < cost; call += 1) await env.DB.prepare("write").run();
    mocks.published.push(input.scheduledTransition.workId);
  },
}));
vi.mock("../../workers/phase1-foundation/src/domain/catalog-publication", () => ({ repairCatalogReference: async () => "active" }));
vi.mock("../../workers/phase1-foundation/src/domain/public-static-host", () => ({ refreshQueuedStaticPages: async () => 0 }));
vi.mock("../../workers/phase1-foundation/src/domain/owner-features", () => ({ expireWifiLeads: async () => 0 }));

const { processScheduledWork } = await import("../../workers/phase1-foundation/src/scheduled-work");
const { SCHEDULE_CATALOG_CRON } = await import("../../workers/phase1-foundation/src/cron-schedules");

function fakeEnv() {
  let calls = 0;
  const statement = (sql: string) => ({
    bind: () => statement(sql),
    first: async () => { calls += 1; return sql.includes("AS due") ? { due: 1 } : { business_id: "b", page_id: "p", draft_revision: 1 }; },
    all: async () => { calls += 1; return { results: [] }; },
    run: async () => { calls += 1; return { success: true, meta: { changes: 1 } }; },
  });
  return { env: { APP_ENV: "local", DB: { prepare: statement, batch: async () => { calls += 1; return []; } } }, calls: () => calls };
}

describe("cron stop and resume", () => {
  beforeEach(() => {
    Object.assign(mocks, { cost: [], claimed: [], released: [], finished: [], published: [] });
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("claims only what fits, and leaves the rest pending for the next run", async () => {
    mocks.claimed = Array.from({ length: 20 }, (_, index) => ({ id: `w${index}`, generation: 1 }));
    const { env, calls } = fakeEnv();
    await processScheduledWork(env as never, Date.now(), SCHEDULE_CATALOG_CRON);
    // 850 work calls on the free plan, 150 reserved per publish: five claimed, the other fifteen never touched.
    expect(mocks.published).toEqual(["w0", "w1", "w2", "w3", "w4"]);
    expect(mocks.released).toEqual([]);
    expect(calls()).toBeLessThanOrEqual(900);
  });

  it("puts back the item a run is cut in and every item after it, without failing them", async () => {
    mocks.claimed = Array.from({ length: 5 }, (_, index) => ({ id: `w${index}`, generation: 1 }));
    mocks.cost = [100, 1_000];
    const { env, calls } = fakeEnv();
    await processScheduledWork(env as never, Date.now(), SCHEDULE_CATALOG_CRON);
    expect(mocks.published).toEqual(["w0"]);
    expect(mocks.released).toEqual([["w1", "w2", "w3", "w4"]]);
    expect(mocks.finished).toEqual([]);
    expect(calls()).toBeLessThanOrEqual(900);
  });

  it("records a page too large for a whole run as failed, so it does not block fresh work forever", async () => {
    mocks.claimed = Array.from({ length: 3 }, (_, index) => ({ id: `w${index}`, generation: 1 }));
    mocks.cost = [5_000];
    const { env, calls } = fakeEnv();
    await processScheduledWork(env as never, Date.now(), SCHEDULE_CATALOG_CRON);
    expect(mocks.finished).toEqual([{ workId: "w0", errorCode: "subrequest_budget_exceeded" }]);
    expect(mocks.released).toEqual([["w1", "w2"]]);
    expect(calls()).toBeLessThanOrEqual(900);
  });

  it("stops after a publish that swallowed the refused call, and puts back the rest", async () => {
    mocks.claimed = Array.from({ length: 4 }, (_, index) => ({ id: `w${index}`, generation: 1 }));
    mocks.cost = [10, "swallow"];
    const { env, calls } = fakeEnv();
    await processScheduledWork(env as never, Date.now(), SCHEDULE_CATALOG_CRON);
    expect(mocks.published).toEqual(["w0", "w1"]);
    expect(mocks.released).toEqual([["w2", "w3"]]);
    expect(mocks.finished).toEqual([]);
    expect(calls()).toBeLessThanOrEqual(900);
  });

  it("uses the paid plan's limit when it is set", async () => {
    mocks.claimed = Array.from({ length: 80 }, (_, index) => ({ id: `w${index}`, generation: 1 }));
    const { env } = fakeEnv();
    await processScheduledWork({ ...env, CRON_SUBREQUEST_LIMIT: "10000" } as never, Date.now(), SCHEDULE_CATALOG_CRON);
    // Still at most 50 per run, as before.
    expect(mocks.published).toHaveLength(50);
  });
});
