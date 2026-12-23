import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  budgetLimits, createSubrequestBudget, meterBindings, SubrequestBudgetExceeded,
} from "../../workers/phase1-foundation/src/domain/subrequest-budget";

describe("cron subrequest budget", () => {
  it("keeps a 10% margin under the plan limit and 50 calls for bookkeeping", () => {
    expect(budgetLimits(undefined)).toEqual({ workStop: 850, bookkeepingStop: 900, externalStop: 40 });
    expect(budgetLimits("10000")).toEqual({ workStop: 8950, bookkeepingStop: 9000, externalStop: 8000 });
    // Nonsense or tiny values fall back to the free plan rather than a budget the run cannot work with.
    expect(budgetLimits("abc")).toEqual(budgetLimits(undefined));
    expect(budgetLimits("500")).toEqual(budgetLimits(undefined));
  });

  it("reads the paid plan's limit from the Worker config the deploy uses", () => {
    const config = readFileSync("wrangler.jsonc", "utf8");
    const value = /"CRON_SUBREQUEST_LIMIT":\s*"([^"]*)"/.exec(config)?.[1];
    expect(value).toBe("10000");
    expect(budgetLimits(value).bookkeepingStop).toBeLessThan(10_000);
  });

  it("refuses work past the stop line but lets bookkeeping use the reserve, and never the platform margin", () => {
    const budget = createSubrequestBudget({ workStop: 3, bookkeepingStop: 5, externalStop: 1 });
    budget.charge("internal"); budget.charge("internal"); budget.charge("external");
    expect(() => budget.charge("internal")).toThrow(SubrequestBudgetExceeded);
    expect(budget.exhausted).toBe(true);
    budget.charge("internal", true); budget.charge("internal", true);
    expect(() => budget.charge("internal", true)).toThrow(SubrequestBudgetExceeded);
    expect(budget.used).toBe(5);
  });

  it("caps internet requests on their own on the free plan", () => {
    const budget = createSubrequestBudget({ workStop: 100, bookkeepingStop: 100, externalStop: 2 });
    budget.charge("external"); budget.charge("external");
    expect(() => budget.charge("external")).toThrow(SubrequestBudgetExceeded);
    expect(budget.remaining()).toBe(98);
  });

  it("charges each D1 query and each batch once, R2 calls, and fetcher calls; plain values pass through", async () => {
    const real = { sql: "", bound: [] as unknown[] };
    const created: object[] = [];
    const statement = (sql: string, bound: unknown[] = []): { sql: string; bind: (...values: unknown[]) => unknown; first: () => Promise<unknown>; all: () => Promise<unknown> } => {
      const made = { sql, bound, bind: (...values: unknown[]) => statement(sql, values),
        first: async () => ({ sql, bound }), all: async () => ({ results: [] }), run: async () => ({ success: true }) };
      created.push(made);
      return made;
    };
    const seenInBatch: unknown[] = [];
    const DB = { prepare: (sql: string) => statement(sql), batch: async (items: unknown[]) => { seenInBatch.push(...items); return []; } };
    const BUCKET = { head: async () => null, put: async () => null, get: async () => null };
    const ASSETS = { fetch: async () => new Response("ok") };
    const budget = createSubrequestBudget({ workStop: 100, bookkeepingStop: 100, externalStop: 10 });
    const env = meterBindings({ APP_ENV: "local", DB, BUCKET, ASSETS, real }, budget);
    expect(env.APP_ENV).toBe("local");
    const bound = env.DB.prepare("SELECT ?").bind(1) as ReturnType<typeof statement>;
    expect(await bound.first()).toEqual({ sql: "SELECT ?", bound: [1] });
    await env.DB.prepare("SELECT 2").all();
    expect(budget.used).toBe(2);
    await env.DB.batch([env.DB.prepare("A").bind(1) as object, env.DB.prepare("B")]);
    expect(budget.used).toBe(3);
    // D1 receives its own statement objects, not the wrappers.
    expect(seenInBatch.map((item) => (item as { sql: string }).sql)).toEqual(["A", "B"]);
    expect(seenInBatch.every((item) => created.includes(item as object))).toBe(true);
    await env.BUCKET.head(); await env.BUCKET.put(); await env.BUCKET.get();
    await env.ASSETS.fetch();
    expect(budget.used).toBe(7);
    expect(env.real).toBe(real);
  });
});
