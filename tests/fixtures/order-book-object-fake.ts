// Runs the real OrderBookObject (workers/phase1-foundation/src/order-book-object.ts) in Node: each object gets its own
// in-memory SQLite (node:sqlite) behind a stand-in for ctx.storage.sql, and the namespace hands out one object per name,
// as Durable Objects do. Tests pass it as env.ORDER_BOOK to reach the same code path as staging and production.
import { DatabaseSync } from "node:sqlite";
import type { D1Database } from "@cloudflare/workers-types";
import { OrderBookObject } from "../../workers/phase1-foundation/src/order-book-object";

type Written = { rowsWritten: number };

/** ctx.storage.sql.exec over node:sqlite: a cursor with toArray() and rowsWritten. */
function sqlStorage(db: DatabaseSync, written: Written) {
  return {
    exec(query: string, ...args: unknown[]) {
      const statement = db.prepare(query);
      const reads = statement.columns().length > 0;
      const rows = reads ? statement.all(...(args as never[])) : [];
      // A write with RETURNING has columns too; its changed rows still count as written.
      const changes = !reads ? Number(statement.run(...(args as never[])).changes)
        : /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(query) ? Number((db.prepare("SELECT changes() AS n").get() as { n: number }).n) : 0;
      written.rowsWritten += changes;
      return { toArray: () => rows, rowsWritten: changes };
    },
  };
}

export type FakeOrderBook = {
  namespace: { idFromName(name: string): string; get(id: string): OrderBookObject };
  /** Waits for the object's constructor work (the schema migration), as the runtime does before the first call. */
  ready(id: string): Promise<void>;
  /** Runs SQL straight on an object's SQLite (seeding and checks); the object must have been reached once. */
  query<T = Record<string, unknown>>(id: string, sql: string, ...args: unknown[]): T[];
  /** Rows written in every object's SQLite since the start (what the Durable Object storage bills). */
  written: Written;
  /** The alarm time each object set, by page id. */
  alarms: Map<string, number>;
  objects: Map<string, OrderBookObject>;
  /** Waits for what the objects handed to ctx.waitUntil. */
  settled(): Promise<void>;
  /** A page's object starts again with its storage and alarm kept, as after an eviction or a deploy; `env` is the new Worker's. */
  restart(id: string, env?: Record<string, unknown>): void;
};

/** The runtime's ping and pong pair, which the object sets when it starts; Node has none. */
(globalThis as { WebSocketRequestResponsePair?: unknown }).WebSocketRequestResponsePair ??= class { constructor(readonly request: string, readonly response: string) {} };

/** `env`: what else the object reads from its Worker's environment (the push keys a reminder needs). */
export function fakeOrderBook(db: D1Database, env: Record<string, unknown> = {}): FakeOrderBook {
  const written: Written = { rowsWritten: 0 };
  const alarms = new Map<string, number>();
  const objects = new Map<string, OrderBookObject>();
  const starting = new Map<string, Promise<unknown>>();
  const stubs = new Map<string, OrderBookObject>();
  const files = new Map<string, DatabaseSync>();
  const background: Array<Promise<unknown>> = [];
  const namespace = {
    idFromName: (name: string) => name,
    get(id: string) {
      const known = stubs.get(id);
      if (known) return known;
      let object = objects.get(id);
      if (!object) {
        const file = files.get(id) ?? new DatabaseSync(":memory:");
        files.set(id, file);
        const ctx = {
          storage: {
            sql: sqlStorage(file, written),
            getAlarm: async () => alarms.get(id) ?? null,
            setAlarm: async (at: number) => { alarms.set(id, at); },
            deleteAlarm: async () => { alarms.delete(id); },
          },
          blockConcurrencyWhile: <T>(work: () => Promise<T>) => { const running = work(); starting.set(id, running); return running; },
          waitUntil: (work: Promise<unknown>) => { background.push(work); },
          // live connections: none here (phase1-order-book-runtime.test.ts opens real ones in workerd)
          setWebSocketAutoResponse: () => undefined, getWebSockets: () => [],
        };
        object = new OrderBookObject(ctx as never, { ...env, DB: db } as never);
        objects.set(id, object);
      }
      const target = object;
      // A call through the stub waits for the constructor's blockConcurrencyWhile, as the runtime's input gate does.
      const stub = new Proxy(target, { get: (inner, name) => {
        const value = (inner as unknown as Record<string | symbol, unknown>)[name];
        return typeof value === "function" ? async (...args: unknown[]) => { await starting.get(id); return (value as (...all: unknown[]) => unknown).apply(inner, args); } : value;
      } });
      stubs.set(id, stub);
      return stub;
    },
  };
  return { namespace, written, alarms, objects, settled: async () => { await Promise.all(background.splice(0)); },
    restart: (id, next) => { stubs.delete(id); objects.delete(id); env = next ?? env; },
    ready: async (id) => { await starting.get(id); },
    query: <T>(id: string, sql: string, ...args: unknown[]) => {
      const statement = files.get(id)!.prepare(sql);
      return (statement.columns().length > 0 ? statement.all(...(args as never[])) : (statement.run(...(args as never[])), [])) as T[];
    } };
}
