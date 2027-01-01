// Owns why the load test copy answered 5xx. For a request of the run (lab-entry.ts) the bindings the app uses are wrapped:
// a throw is noted with the binding, the operation and the error's name and message, and thrown on unchanged. No SQL
// values or ids are noted: a statement is named by its verb and first table, and the message is scrubbed and cut to 200.
// The same wrappers count what each statement cost (lab-cost.ts).
import { AsyncLocalStorage } from "node:async_hooks";
import { batchCost, execCost, statementCost, type Spent } from "./lab-cost";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the bindings' own types are not needed to pass calls through
type Any = any;
type Seen = { prefix: string; notes: { error: unknown; text: string }[]; spent: Spent; cause?: string };
export const seeing = new AsyncLocalStorage<Seen>();

const clean = (text: string) => text.replace(/[^\x20-\x7e]/g, "?").replace(/[0-9a-f]{8}-[0-9a-f-]{27}|[A-Za-z0-9_-]{32,}|\d{7,}/gi, "*");
function describe(error: unknown): string {
  const e = error as Any;
  // what a Durable Object's error says of itself: overloaded, retryable, and remote (thrown inside the object)
  const flags = ["overloaded", "retryable", "remote"].filter((flag) => e?.[flag]);
  return `${clean(String(e?.name ?? typeof error))}: ${clean(String(e?.message ?? error)).slice(0, 200)}${flags.length ? ` [${flags.join(",")}]` : ""}`;
}

/** LOADTEST_THROW (local debug only, setup.mjs): "ORDER_BOOK.guard:3,object:DB.first:2" throws on the 3rd and 2nd such call. */
const calls = new Map<string, number>();
function fake(spec: string | undefined, where: string): void {
  if (!spec) return;
  const n = (calls.get(where) ?? 0) + 1;
  calls.set(where, n);
  if (spec.split(",").includes(`${where}:${n}`)) throw new Error("faked binding throw");
}

/** The call as it was: its own result or its own throw, which is noted on the way. */
function watched(env: Any, where: string, label: string, call: () => Any): Any {
  const seen = seeing.getStore();
  if (!seen) return call();
  const note = (error: unknown) => { seen.notes.push({ error, text: `${where}${label}: ${describe(error)}` }); };
  let result: Any;
  try {
    fake(env.LOADTEST_THROW, seen.prefix.trim() + where);
    result = call();
  } catch (error) { note(error); throw error; }
  if (typeof result?.then !== "function") return result;
  return result.then((value: unknown) => value, (error: unknown) => { note(error); throw error; });
}

/** The app's own error handler got this: it is the cause of the answer. */
export function caught(error: unknown): void {
  const seen = seeing.getStore();
  if (!seen) return;
  const noted = seen.notes.find((note) => note.error === error);
  seen.cause = noted?.text ?? `app: ${describe(error)}${seen.notes.length ? ` | earlier ${seen.notes.at(-1)!.text}` : ""}`;
}
export const causeOf = (seen: Seen, status: number): string =>
  (seen.prefix + (seen.cause ?? (seen.notes.slice(-2).map((note) => note.text).join(" | ") || `app: no binding threw, status ${status}`))).slice(0, 400);

// a batch needs D1's own statements back
const originals = new WeakMap<object, Any>(), labels = new WeakMap<object, string>(), texts = new WeakMap<object, string>(), bounds = new WeakMap<object, unknown[]>();
const labelOf = (sql: string) => {
  const table = /\b(?:FROM|INTO|UPDATE)\s+(\w+)/i.exec(sql)?.[1];
  return `(${/^\s*(\w+)/.exec(sql)?.[1]?.toUpperCase() ?? "?"}${table ? ` ${table}` : ""})`;
};
function statement(env: Any, real: Any, label: string, sql: string, bound: unknown[] = []): Any {
  const wrapper: Any = { bind: (...values: unknown[]) => statement(env, watched(env, "DB.bind", label, () => real.bind(...values)), label, sql, values) };
  for (const op of ["first", "all", "run", "raw"]) {
    wrapper[op] = (...args: unknown[]) => watched(env, `DB.${op}`, label, () => {
      const seen = seeing.getStore();
      return seen ? statementCost(seen.spent, sql, bound, real, op, args) : real[op](...args);
    });
  }
  originals.set(wrapper, real);
  labels.set(wrapper, label);
  texts.set(wrapper, sql);
  bounds.set(wrapper, bound);
  return wrapper;
}
/** D1 itself, or a session of it. */
function database(env: Any, real: Any): Any {
  return {
    prepare: (sql: string) => statement(env, watched(env, "DB.prepare", labelOf(sql), () => real.prepare(sql)), labelOf(sql), sql),
    batch: (list: object[]) => watched(env, "DB.batch", `(${list.length}, first ${labels.get(list[0]!)?.slice(1, -1) ?? "?"})`,
      () => {
        const seen = seeing.getStore(), call = () => real.batch(list.map((one) => originals.get(one) ?? one));
        return seen ? batchCost(seen.spent, list.map((one) => texts.get(one) ?? ""), list.map((one) => bounds.get(one) ?? []), call) : call();
      }),
    exec: (sql: string) => watched(env, "DB.exec", labelOf(sql), () => {
      const seen = seeing.getStore();
      return seen ? execCost(seen.spent, sql, () => real.exec(sql)) : real.exec(sql);
    }),
    dump: () => watched(env, "DB.dump", "", () => real.dump()),
    withSession: (...args: unknown[]) => database(env, watched(env, "DB.withSession", "", () => real.withSession(...args))),
    getBookmark: () => real.getBookmark(),
  };
}
/** A Durable Object stub: fetch and the RPC methods, called on the stub itself. */
const stub = (env: Any, real: Any): Any => new Proxy({}, {
  get: (_target, name) => typeof name !== "string" || name === "then" ? undefined : name === "id" || name === "name" ? real[name]
    : (...args: unknown[]) => watched(env, `ORDER_BOOK.${name}`, "", () => real[name](...args)),
});
const namespace = (env: Any, real: Any): Any => ({
  idFromName: (name: string) => real.idFromName(name),
  idFromString: (id: string) => real.idFromString(id),
  newUniqueId: (...args: unknown[]) => real.newUniqueId(...args),
  get: (...args: unknown[]) => stub(env, watched(env, "ORDER_BOOK.get", "", () => real.get(...args))),
  getByName: (...args: unknown[]) => stub(env, watched(env, "ORDER_BOOK.getByName", "", () => real.getByName(...args))),
});

const wrapped = new WeakMap<object, Any>();
/** The env with D1, the order book and the rate limiters watched; everything else as it is. */
export function watchEnv<T extends object>(env: T): T {
  let out = wrapped.get(env);
  if (out) return out;
  out = { ...env } as Any;
  for (const [key, real] of Object.entries(env as Any) as [string, Any][]) {
    if (key === "DB") out.DB = database(env, real);
    else if (key === "ORDER_BOOK") out.ORDER_BOOK = namespace(env, real);
    else if (key.endsWith("_LIMITER")) out[key] = { limit: (options: unknown) => watched(env, `${key}.limit`, "", () => real.limit(options)) };
  }
  wrapped.set(env, out);
  return out;
}
