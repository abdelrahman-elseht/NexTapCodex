// Owns how the order book is stored: one SQL statement at a time over the page's Durable Object or D1, and the table's versions.
// The rules over it are domain/order-book.ts and order-book-made.ts.
import type { D1Database } from "@cloudflare/workers-types";

/** One SQL statement at a time: the Durable Object's own SQLite, or D1. */
export interface OrderSql {
  all<T>(query: string, ...args: unknown[]): Promise<T[]>;
  /** Runs a write; returns the rows it changed (more than 0 is all that callers read). */
  run(query: string, ...args: unknown[]): Promise<number>;
}

/** D1 as an OrderSql: the tests and any Worker without the ORDER_BOOK binding. */
export function d1OrderSql(db: D1Database): OrderSql {
  const bind = (query: string, args: unknown[]) => db.prepare(query).bind(...args.map((value) => value === undefined ? null : value));
  return {
    all: async <T>(query: string, ...args: unknown[]) => (await bind(query, args).all<T>()).results ?? [],
    run: async (query: string, ...args: unknown[]) => (await bind(query, args).run()).meta.changes ?? 0,
  };
}

/**
 * The schema, one list of statements per version. The object keeps its version in order_book_meta and applies what is
 * missing when it starts (inside blockConcurrencyWhile, order-book-object.ts), so a new column ships as a new entry here
 * and a Worker rolled back to an older release still reads the rows (entries only add).
 * order_book_meta also holds single values that need no version, as any release reads past a name it does not know: "page", "zone:",
 * "rolled_up:", "full_run_at" (order-book-later.ts) and "waiting_told" (order-book-waiting.ts: when the owner was last told of orders
 * nobody confirmed).
 * k: the time-ordered key (order time in ms * 1000 + a counter), the table's rowid, so rows sit in time order and only the
 * order id needs a second index (an insert writes 2 rows, a state change 1).
 */
const MIGRATIONS: readonly (readonly string[])[] = [
  [`CREATE TABLE IF NOT EXISTS order_book (k INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, page_id TEXT NOT NULL, table_key TEXT NOT NULL,
    device_key TEXT NOT NULL, state TEXT NOT NULL, created_at INTEGER NOT NULL, repeat_key TEXT, ip_key TEXT, closed_by TEXT, closed_at INTEGER,
    guest_cancelled INTEGER NOT NULL DEFAULT 0, group_members TEXT, claim_key TEXT, claim_last3 TEXT, claim_first_name TEXT, claim_stamped_at TEXT)`],
  // 2: the server's priced total without the delivery fee, in minor units, for the loyalty minimum; NULL when it had none.
  ["ALTER TABLE order_book ADD COLUMN stamp_total_minor INTEGER"],
  // 3: what the order's stamp made of the guest's card (StampNote as JSON), so the guest's status check carries it.
  ["ALTER TABLE order_book ADD COLUMN stamp_note TEXT"],
  // 4: after the confirm (owner, Dec 20 and 22; domain/order-book-made.ts). ready_in_minutes: the guest's countdown from the confirm
  // (NULL: none); ready_at: when staff marked it ready; guest_push: the guest's Web Push subscription as JSON, gone with the row;
  // staff_cancelled_at, _by: staff cancelled the confirmed order. The row stays 'done', so the day's orders still count it (as cancelled, not confirmed).
  ["ALTER TABLE order_book ADD COLUMN ready_in_minutes INTEGER", "ALTER TABLE order_book ADD COLUMN ready_at INTEGER",
    "ALTER TABLE order_book ADD COLUMN guest_push TEXT", "ALTER TABLE order_book ADD COLUMN staff_cancelled_at INTEGER",
    "ALTER TABLE order_book ADD COLUMN staff_cancelled_by TEXT"],
  // 5: guest_got_at: the guest tapped "I got it", whether or not staff marked the order ready (ready_at is staff's alone).
  // scanned: 1 on an order a waiter's scan brought in, whose device_key is the staff phone's, not the guest's.
  ["ALTER TABLE order_book ADD COLUMN guest_got_at INTEGER", "ALTER TABLE order_book ADD COLUMN scanned INTEGER"],
  // 6: an order that rang no phone (domain/order-held.ts): what the push would have carried, apart from the order's row, until a
  // phone has it (content NULL from then) or it is answered, 24 hours at most. Only the Durable Object writes it.
  ["CREATE TABLE IF NOT EXISTS order_held (id TEXT PRIMARY KEY, at INTEGER NOT NULL, content TEXT)"],
  // 7: what was ordered and by whom, for the café's history (domain/order-records.ts). On the order's own row, so it costs no
  // extra row written; the nightly run copies it to D1's day packs, and it goes with the row.
  ["ALTER TABLE order_book ADD COLUMN record TEXT"],
  // 8: the ids of the codes whose friends got their stamp with this order (domain/order-book-friends.ts), for a phone that comes back.
  ["ALTER TABLE order_book ADD COLUMN friends_stamped TEXT"],
  // 9: the loyalty gift the order uses, as JSON (domain/order-book-gift.ts); NULL on an order without one.
  ["ALTER TABLE order_book ADD COLUMN gift TEXT"],
  // 10: an order for a later time (domain/order-book-later.ts), times in ms: when the guest wants it, when staff must start, when they did,
  // the next reminder and the last one. Only a booked order writes them, and only it is in the index: any other order still writes 2 rows.
  ["ALTER TABLE order_book ADD COLUMN due_at INTEGER", "ALTER TABLE order_book ADD COLUMN start_at INTEGER", "ALTER TABLE order_book ADD COLUMN started_at INTEGER",
    "ALTER TABLE order_book ADD COLUMN remind_at INTEGER", "ALTER TABLE order_book ADD COLUMN told_at INTEGER",
    "CREATE INDEX IF NOT EXISTS order_book_due ON order_book (due_at) WHERE due_at IS NOT NULL"],
  // 11: an order that rang the staff's open screens (domain/staff-ring.ts), until it is answered or 5 minutes have passed; written
  // only while a staff screen is connected, one row. Only the Durable Object writes it.
  ["CREATE TABLE IF NOT EXISTS order_ring (id TEXT PRIMARY KEY, at INTEGER NOT NULL, rule TEXT NOT NULL, content TEXT NOT NULL) WITHOUT ROWID"],
  // 12: a cashier's request for the customer to approve a gift on this order, and how it ended, as JSON (domain/order-book-ask.ts).
  ["ALTER TABLE order_book ADD COLUMN gift_ask TEXT"],
  // 13: what a waiting order's row keeps beside its record so a staff screen that connects later gets it (domain/order-catch-up.ts), written
  // with the order's insert. It takes the place of order_ring (11): its content goes, and the table stays for a Worker rolled back.
  ["ALTER TABLE order_book ADD COLUMN ring TEXT", "DELETE FROM order_ring"],
];
export const ORDER_BOOK_SCHEMA_VERSION = MIGRATIONS.length;

/** Brings the schema up to ORDER_BOOK_SCHEMA_VERSION. Safe to run again. Returns the version it found. */
export async function migrateOrderBook(sql: OrderSql): Promise<number> {
  await sql.run("CREATE TABLE IF NOT EXISTS order_book_meta (name TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const found = Number((await sql.all<{ value: string }>("SELECT value FROM order_book_meta WHERE name='schema_version'"))[0]?.value ?? 0);
  for (let version = found; version < MIGRATIONS.length; version += 1) {
    for (const statement of MIGRATIONS[version]!) {
      // Two first calls at once on D1 (no object to queue them) both run a step: an added column already there is that step done.
      try { await sql.run(statement); } catch (error) {
        if (!(/^ALTER TABLE \w+ ADD COLUMN/i.test(statement) && /duplicate column/i.test(String((error as Error)?.message ?? error)))) throw error;
      }
    }
    await sql.run("INSERT INTO order_book_meta (name,value) VALUES ('schema_version',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value", String(version + 1));
  }
  return found;
}
