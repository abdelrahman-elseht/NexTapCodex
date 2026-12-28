// A D1 stand-in over node:sqlite with the order history's real tables (migrations 0042, 0058 and 0059): what the order book's
// nightly run writes and the owner's read reads. A batch is one transaction, as D1's is; `failNext` makes the next one fail
// after its first statement, as a run cut off halfway would.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";

const MIGRATIONS = ["0042_page_order_days.sql", "0058_order_history.sql", "0059_order_day_items_packed.sql"];

export type HistoryD1 = {
  db: D1Database; file: DatabaseSync;
  /** `page|day` of every day with totals, oldest first. */
  days(): string[];
  failNext(): void;
  /** Every statement run since the start, for tests of what a run reads and writes. */
  queries: string[];
};

export function historyD1(): HistoryD1 {
  const file = new DatabaseSync(":memory:");
  for (const name of MIGRATIONS) file.exec(readFileSync(resolve("infra/cloudflare/d1/migrations", name), "utf8"));
  const queries: string[] = [];
  let fail = false;
  // D1 gives a BLOB back as an array of numbers
  const asD1 = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value instanceof Uint8Array ? [...value] : value]));
  const statement = (query: string, args: unknown[]) => {
    const run = () => {
      queries.push(query);
      return file.prepare(query).run(...(args as never[]));
    };
    return {
      bind: (...values: unknown[]) => statement(query, values),
      all: async () => { queries.push(query); return { results: (file.prepare(query).all(...(args as never[])) as Array<Record<string, unknown>>).map(asD1) }; },
      first: async () => { queries.push(query); const row = file.prepare(query).get(...(args as never[])) as Record<string, unknown> | undefined; return row ? asD1(row) : null; },
      run: async () => ({ meta: { changes: Number(run().changes) } }),
      execute: run,
    };
  };
  const db = {
    prepare: (query: string) => statement(query, []),
    batch: async (statements: Array<{ execute(): unknown }>) => {
      file.exec("BEGIN");
      try {
        statements.forEach((item, index) => {
          if (fail && index === 1) { fail = false; throw new Error("d1_cut_off"); }
          item.execute();
        });
        if (fail) { fail = false; throw new Error("d1_cut_off"); }
        file.exec("COMMIT");
      } catch (error) {
        file.exec("ROLLBACK");
        throw error;
      }
      return statements.map(() => ({ meta: {} }));
    },
  } as unknown as D1Database;
  return { db, file, queries, failNext: () => { fail = true; },
    days: () => (file.prepare("SELECT page_id||'|'||day AS key FROM page_order_days ORDER BY page_id,day").all() as Array<{ key: string }>).map((row) => row.key) };
}
