// Owns the hourly cleanup loop shared by the guest order tables (loyalty history, order claims, order limits): delete the
// oldest rows in the order they were written, a bounded batch at a time, until caught up. Excludes what each table keeps
// (domain/loyalty.ts, domain/pager-order-guard.ts) and when it runs (scheduled-work.ts).
import type { D1Database } from "@cloudflare/workers-types";

export type PrunedTable = "loyalty_events" | "loyalty_order_claims" | "loyalty_reward_claims" | "pager_order_guard";

/**
 * Deletes the oldest rows of a table older than `before`, `limit` at a time, until a round deletes fewer than `limit`
 * or `maxRounds` ran (the next hourly run carries on). Rows are walked in rowid order, which is the order they were
 * written, so no index on their time is needed (each index costs a written row on every insert and every delete) and a
 * round reads only `limit` rows. One subrequest per round. Returns the rows deleted.
 */
export async function pruneOldest(db: D1Database, table: PrunedTable, before: string | number, limit: number, maxRounds: number): Promise<number> {
  const statement = db.prepare(`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} ORDER BY rowid LIMIT ?) AND created_at<?`);
  let deleted = 0;
  for (let round = 0; round < maxRounds; round += 1) {
    const changes = (await statement.bind(limit, before).run()).meta.changes ?? 0;
    deleted += changes;
    if (changes < limit) break;
  }
  return deleted;
}

