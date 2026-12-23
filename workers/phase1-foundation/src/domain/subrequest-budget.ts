// Counts the subrequests one cron run makes, so the run stops before Cloudflare's per-invocation limit and leaves the
// rest for the next run instead of failing half way. Excludes what each job does (scheduled-work.ts).
//
// Cloudflare counts every D1 query or batch, every R2/KV call, every fetch through a binding, and every fetch() to the
// internet (developers.cloudflare.com/workers/platform/limits, read 2026-12-11):
//   Free: 1,000 to Cloudflare services and 50 to the internet per invocation.
//   Paid: 10,000 in total by default (configurable in Wrangler up to 10 million).
// Unset CRON_SUBREQUEST_LIMIT means the free plan. On the paid plan set it to the plan's limit (10000).
//
// Map: SubrequestBudgetExceeded, SubrequestBudget, budgetLimits, createSubrequestBudget, meterBindings.

export class SubrequestBudgetExceeded extends Error {
  constructor() { super("cron_subrequest_budget_exceeded"); this.name = "SubrequestBudgetExceeded"; }
}

export interface SubrequestBudget {
  /** Calls made so far, to Cloudflare services and to the internet. */
  readonly used: number;
  readonly external: number;
  /** True once a call was refused. Work in progress may have swallowed the error, so callers check this flag. */
  readonly exhausted: boolean;
  /** Calls left for job work before the stop line. */
  remaining(): number;
  /** Records one call, or throws SubrequestBudgetExceeded when it would cross the stop line. Bookkeeping calls (releasing a
   *  claim, recording a result) may go up to the reserve line, which leaves the platform's own margin untouched. */
  charge(kind: "internal" | "external", bookkeeping?: boolean): void;
}

export interface BudgetLimits { workStop: number; bookkeepingStop: number; externalStop: number }

const FREE_INTERNAL = 1_000;
const FREE_EXTERNAL = 50;

/** Stop lines for a platform limit: 10% of it is never used, and 50 calls under that are kept for bookkeeping. The free
 *  plan's 1,000 is the smallest real limit, so a smaller or unreadable value means the free plan. */
export function budgetLimits(configured: string | undefined): BudgetLimits {
  const parsed = Number.parseInt(configured?.trim() ?? "", 10);
  const limit = Number.isFinite(parsed) && parsed >= FREE_INTERNAL ? Math.min(parsed, 10_000_000) : FREE_INTERNAL;
  const bookkeepingStop = Math.floor(limit * 0.9);
  // On the free plan internet requests have their own, much smaller limit; on the paid plan they share the total.
  const externalLimit = limit > FREE_INTERNAL ? limit : FREE_EXTERNAL;
  return { workStop: bookkeepingStop - 50, bookkeepingStop, externalStop: Math.floor(externalLimit * 0.8) };
}

export function createSubrequestBudget(limits: BudgetLimits): SubrequestBudget {
  let used = 0;
  let external = 0;
  let exhausted = false;
  return {
    get used() { return used; },
    get external() { return external; },
    get exhausted() { return exhausted; },
    remaining: () => Math.max(0, limits.workStop - used),
    charge(kind, bookkeeping = false) {
      const stop = bookkeeping ? limits.bookkeepingStop : limits.workStop;
      if (used + 1 > stop || (kind === "external" && external + 1 > limits.externalStop)) {
        exhausted = true;
        throw new SubrequestBudgetExceeded();
      }
      used += 1;
      if (kind === "external") external += 1;
    },
  };
}

const D1_CALLS = new Set(["first", "all", "run", "raw"]);
const STORE_CALLS = new Set(["head", "get", "put", "delete", "list", "createMultipartUpload", "resumeMultipartUpload", "getWithMetadata"]);

/** Wraps a D1 statement so each query is charged; `bind` keeps the wrapper. */
function meterStatement<T extends object>(statement: T, charge: () => void, originals: WeakMap<object, object>): T {
  const wrapped = new Proxy(statement, { get(target, key) {
    const value = Reflect.get(target, key, target) as unknown;
    if (typeof value !== "function") return value;
    if (key === "bind") return (...args: unknown[]) => meterStatement((value as (...a: unknown[]) => object).apply(target, args), charge, originals);
    if (D1_CALLS.has(String(key))) return (...args: unknown[]) => { charge(); return (value as (...a: unknown[]) => unknown).apply(target, args); };
    return (value as (...a: unknown[]) => unknown).bind(target);
  } });
  originals.set(wrapped, statement);
  return wrapped;
}

function meterD1<T extends object>(db: T, charge: () => void): T {
  const originals = new WeakMap<object, object>();
  return new Proxy(db, { get(target, key) {
    const value = Reflect.get(target, key, target) as unknown;
    if (typeof value !== "function") return value;
    if (key === "prepare") return (sql: string) => meterStatement((value as (s: string) => object).call(target, sql), charge, originals);
    // A batch is one subrequest; D1 needs its own statement objects back.
    if (key === "batch") return (statements: object[]) => {
      charge();
      return (value as (s: object[]) => unknown).call(target, statements.map((statement) => originals.get(statement) ?? statement));
    };
    if (key === "exec" || key === "dump") return (...args: unknown[]) => { charge(); return (value as (...a: unknown[]) => unknown).apply(target, args); };
    return (value as (...a: unknown[]) => unknown).bind(target);
  } });
}

function meterCalls<T extends object>(binding: T, names: Set<string>, charge: () => void): T {
  return new Proxy(binding, { get(target, key) {
    const value = Reflect.get(target, key, target) as unknown;
    if (typeof value !== "function") return value;
    if (names.has(String(key))) return (...args: unknown[]) => { charge(); return (value as (...a: unknown[]) => unknown).apply(target, args); };
    return (value as (...a: unknown[]) => unknown).bind(target);
  } });
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/**
 * Returns a copy of `env` whose D1, R2, KV and fetcher bindings charge `budget` on every call, plus `fetchExternal`, a
 * metered fetch() for internet requests (cache purge). Plain variables pass through unchanged.
 */
export function meterBindings<E extends object>(env: E, budget: SubrequestBudget, bookkeeping = false): E & { fetchExternal: typeof fetch } {
  const internal = () => budget.charge("internal", bookkeeping);
  const metered: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(env)) {
    if (!isObject(value)) metered[name] = value;
    else if (typeof value.prepare === "function" && typeof value.batch === "function") metered[name] = meterD1(value, internal);
    else if (typeof value.head === "function" || typeof value.getWithMetadata === "function") metered[name] = meterCalls(value, STORE_CALLS, internal);
    else if (typeof value.fetch === "function") metered[name] = meterCalls(value, new Set(["fetch"]), internal);
    else metered[name] = value;
  }
  const fetchExternal: typeof fetch = (input, init) => { budget.charge("external", bookkeeping); return fetch(input, init); };
  return { ...metered, fetchExternal } as E & { fetchExternal: typeof fetch };
}
