// Owns one page's guest orders as staff and the guest see them: the order limits and spam flags, the order's loyalty
// claim (the order's phone, for the one-tap stamp) and its group guests' claims, confirm and fake marks, the guest's
// status and cancel, and the page's nightly order totals. Phase 3 cost plan: the rows live in a Durable Object per page
// (order-book-object.ts, owned by the staff Worker), so an order writes no D1 row; the claim rides on the order's own row.
// The same class runs on D1 when the Worker has no ORDER_BOOK binding (the tests), where one table holds every page.
// Stores no order content: no item, name or number, only keys (domain/pager-order-guard.ts) and the claim's keyed phone
// hash. Rules and their windows stay in domain/pager-order-guard.ts; the stamp itself in loyalty-order-stamp.ts.
import type { D1Database, DurableObjectNamespace } from "@cloudflare/workers-types";
import { orderLimitsOrDefault } from "./order-limits";
import type { GuestStampView } from "./guest-pager";
import {
  addressFlagWindowMs, flagAfterBlocked, flagAfterCancelled, flagAfterIgnored, flagWindowMs, guestCancelWindowMs, repeatWindowMs,
  tableKey, waitingWindowMs, type GuardResult, type MarkResult,
} from "./pager-order-guard";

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
 * k: the time-ordered key (order time in ms * 1000 + a counter), the table's rowid, so rows sit in time order and only the
 * order id needs a second index (an insert writes 2 rows, a state change 1).
 */
const MIGRATIONS: readonly (readonly string[])[] = [
  [`CREATE TABLE IF NOT EXISTS order_book (k INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, page_id TEXT NOT NULL, table_key TEXT NOT NULL,
    device_key TEXT NOT NULL, state TEXT NOT NULL, created_at INTEGER NOT NULL, repeat_key TEXT, ip_key TEXT, closed_by TEXT, closed_at INTEGER,
    guest_cancelled INTEGER NOT NULL DEFAULT 0, group_members TEXT, claim_key TEXT, claim_last3 TEXT, claim_first_name TEXT, claim_stamped_at TEXT)`],
  // 2: the order's total for the loyalty minimum (owner, Dec 19): the server's priced total without the delivery fee, in
  // minor units; NULL when the order had no server price (an older guest page, items sent by name only).
  ["ALTER TABLE order_book ADD COLUMN stamp_total_minor INTEGER"],
  // 3: staff cancel a confirmed order (owner, Dec 20: a delivery the guest never took). stamp_key: the idempotency key the
  // order's stamp was given with (its group guests' stamps use it with ":g<n>"), so a cancel finds those stamps;
  // staff_cancelled_at / _by: when and by whom. A cancelled order keeps its row and its place in the nightly totals.
  ["ALTER TABLE order_book ADD COLUMN stamp_key TEXT", "ALTER TABLE order_book ADD COLUMN staff_cancelled_at INTEGER",
    "ALTER TABLE order_book ADD COLUMN staff_cancelled_by TEXT"],
  // 4: the guest's pager (owner, Dec 20). ready_in_minutes: the longest preparation time of the order's items plus the owner's
  // buffer, for the guest's countdown from the confirm (NULL when no item has one); ready_at: when staff marked it ready;
  // guest_push: the guest's Web Push subscription (JSON), told once when it is ready; order_no: the order's
  // number in its local day (1, 2, 3...), for staff to call out and for the guest's card. The subscription goes with the row
  // after retention (2 days), like the rest of it.
  ["ALTER TABLE order_book ADD COLUMN ready_in_minutes INTEGER", "ALTER TABLE order_book ADD COLUMN ready_at INTEGER",
    "ALTER TABLE order_book ADD COLUMN guest_push TEXT", "ALTER TABLE order_book ADD COLUMN order_no INTEGER"],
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

/** The order's phone, for the one-tap stamp: the keyed phone hash (domain/loyalty-keys.ts), its last 3 digits, first name. */
export type OrderClaim = { key: string; last3: string; firstName: string | null };

export type GuardInput = {
  table: string; device: string; address?: string | null;
  /** The id the guest's phone gave the order (its idempotency key); a new one when absent. */
  orderId?: string; newDevice?: boolean; repeatKey?: string | null; now?: number; newId?: () => string;
  limits?: { tableWaitingMax?: unknown; phoneGapMinutes?: unknown } | null;
  /** The group guests' claims (domain/loyalty-guest.ts groupMembersJson), on the order's own row. */
  groupMembers?: string | null;
  /** Only when the business has loyalty on. */
  claim?: OrderClaim | null;
  /** The page's time zone, for the nightly totals. */
  timeZone?: string | null;
  /** The server's priced total without the delivery fee (minor units), for the loyalty minimum; null when not priced. */
  stampTotalMinor?: number | null;
  /** The longest item preparation time plus the owner's buffer (minutes), for the guest's countdown; null when none. */
  readyInMinutes?: number | null;
  /** The guest's Web Push subscription (guestPushJson), when the guest's phone already allowed notifications. */
  push?: string | null;
};
/** What the guest's page is told: an order staff ignored reads 'ignored' (owner, 2026-12-14: the guest sees it and may call). */
export type GuestOrderState = "waiting" | "confirmed" | "cancelled" | "ignored";
/**
 * The guest pager's view of an order (owner, Dec 20): the state ('ready' once staff marked it ready; 'cancelled' also when
 * staff cancelled it after confirming), when it was confirmed and made ready (ms), its countdown minutes, its number of
 * the day, and whether it holds a stamp. Only pages that ask for it get it (routes/pager.ts status with v 2, and the live
 * connection); older pages keep GuestOrderState.
 */
export type GuestOrderView = { state: GuestOrderState | "ready"; confirmedAt?: number; readyAt?: number; readyInMinutes?: number; orderNo?: number;
  stamped?: boolean; staffCancelled?: boolean };
export type CancelResult = { cancelled: { table: string } } | { state: GuestOrderState | null };
/** totalMinor: the order's stampTotalMinor (null when the order had no server price, or was stored before Dec 19). */
/** The stamps a staff cancel has to take back: the order's stamp key (null on an order stamped before Dec 20), its
 * claim's card key and when it was stamped (finds an older stamp by card and time). */
export type CancelledStamp = { key: string | null; claimKey: string | null; at: string };
/** A staff cancel (staffCancel): `again` when this order was cancelled before (the stamps are tried again); `stamp` when
 * the order still holds a stamp. Refused when the order is not confirmed, the guest cancelled it, or it is unknown or older
 * than the window. */
export type StaffCancelResult = { ok: true; again: boolean; stamp: CancelledStamp | null }
  | { ok: false; reason: "not_confirmed" | "guest_cancelled" | "order_not_found" };
/** Staff marked a confirmed order ready: `push` is the guest's subscription to notify (one write, no read); `already`
 * when it was ready before (nothing written, nobody notified again). Refused when the order is not confirmed or was cancelled. */
export type ReadyResult = { ok: true; push: string | null; readyAt: number } | { ok: true; already: true; readyAt: number } | { ok: false };
export type TakeClaimResult = { claim: OrderClaim; totalMinor: number | null } | { refused: "already_stamped" | "order_cancelled" | "order_not_found" };
export type DayTotals = { day: string; orders: number; confirmed: number; cancelled: number; ignored: number; blocked: number; dineIn: number;
  delivery: number; pickup: number; stamped: number; byHour: number[]; medianConfirmSeconds: number | null };

/** What every caller of one page's orders uses: the object's RPC stub and the class below have the same methods. */
export interface OrderBookApi {
  guard(input: GuardInput): Promise<GuardResult>;
  takeScanned(input: { table: string; device: string; orderId: string; now?: number; claim?: OrderClaim | null; timeZone?: string | null; stampTotalMinor?: number | null;
    readyInMinutes?: number | null }): Promise<"taken" | "already" | "cancelled">;
  release(orderId: string): Promise<void>;
  sentBy(orderId: string, by: { device: string } | { address: string }): Promise<boolean>;
  mark(orderId: string, action: "done" | "ignore", by?: string, now?: number, readyToo?: boolean): Promise<MarkResult>;
  ready(orderId: string, now?: number): Promise<ReadyResult>;
  state(orderId: string): Promise<GuestOrderState | null>;
  view(orderId: string): Promise<GuestOrderView | null>;
  savePush(orderId: string, push: string): Promise<boolean>;
  stampedClaim(orderId: string): Promise<string | null>;
  cancel(orderId: string, now?: number): Promise<CancelResult>;
  claimByPhone(orderId: string, claim: OrderClaim, sinceMs: number): Promise<boolean>;
  takeClaim(orderId: string, sinceMs: number, at: string, stampKey?: string | null): Promise<TakeClaimResult>;
  handBack(orderId: string, at: string): Promise<void>;
  keepStamped(orderId: string, at: string): Promise<void>;
  /** `guest`: the stamp as the guest's page shows it; the object sends it on the order's live connections, nothing stores it. */
  finishStamp(orderId: string, by: string, now?: number, guest?: GuestStampView | null): Promise<void>;
  takeGroup(orderId: string, limit: number): Promise<unknown[]>;
  putBackGroup(orderId: string, members: unknown[]): Promise<void>;
  staffCancel(orderId: string, by: string, sinceMs: number, now?: number): Promise<StaffCancelResult>;
  stampRemoved(orderId: string): Promise<void>;
}

type Row = { table_key: string; device_key: string; state: string; created_at: number; repeat_key: string | null; ip_key: string | null; guest_cancelled: number };
const blockedLogGapMs = 60_000;
/** The longest countdown an order keeps (minutes): 4 hours of preparation and buffer together. */
export const maxReadyInMinutes = 240;
const ZONE = "Africa/Cairo";

/**
 * One page's orders over an OrderSql. Every statement names the page, so the D1 form can hold every page in one table.
 * Inside the Durable Object nothing else runs between two statements of a method (no I/O between them), so each method is
 * atomic there: two taps at once still give one stamp, and a table's limit is never passed.
 */
export class OrderBook implements OrderBookApi {
  private lastKey: number | null = null;
  private zone: string | null = null;

  constructor(private readonly sql: OrderSql, readonly pageId: string) {}

  /** The next time-ordered key, never below the largest one stored (seeded once, then counted in memory). */
  private async nextKey(now: number): Promise<number> {
    if (this.lastKey === null) this.lastKey = Number((await this.sql.all<{ k: number | null }>("SELECT MAX(k) AS k FROM order_book"))[0]?.k ?? 0);
    this.lastKey = Math.max(now * 1000, this.lastKey + 1);
    return this.lastKey;
  }

  /** Keeps the page's time zone for the nightly totals; writes only when it changed. */
  private async keepZone(timeZone: string | null | undefined): Promise<void> {
    if (!timeZone) return;
    if (this.zone === null) this.zone = (await this.sql.all<{ value: string }>("SELECT value FROM order_book_meta WHERE name=?", `zone:${this.pageId}`))[0]?.value ?? "";
    if (this.zone === timeZone) return;
    await this.sql.run("INSERT INTO order_book_meta (name,value) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value", `zone:${this.pageId}`, timeZone);
    this.zone = timeZone;
  }

  private async insert(now: number, values: { id: string; table: string; device: string; state: "waiting" | "blocked"; repeatKey?: string | null;
    address?: string | null; groupMembers?: string | null; claim?: OrderClaim | null; stampTotalMinor?: number | null; readyInMinutes?: number | null;
    push?: string | null; orderNo?: number | null }): Promise<void> {
    const claim = values.claim ?? null;
    const total = Number.isSafeInteger(values.stampTotalMinor) && values.stampTotalMinor! >= 0 ? values.stampTotalMinor! : null;
    const readyIn = Number.isInteger(values.readyInMinutes) && values.readyInMinutes! > 0 && values.readyInMinutes! <= maxReadyInMinutes ? values.readyInMinutes! : null;
    await this.sql.run(`INSERT INTO order_book (k,id,page_id,table_key,device_key,state,created_at,repeat_key,ip_key,group_members,claim_key,claim_last3,claim_first_name,
      stamp_total_minor,ready_in_minutes,guest_push,order_no) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, await this.nextKey(now), values.id, this.pageId, values.table,
    values.device, values.state, now, values.repeatKey ?? null, values.address ?? null, values.groupMembers ?? null, claim?.key ?? null, claim?.last3 ?? null,
    claim?.firstName ?? null, total, readyIn, values.push ?? null, values.orderNo ?? null);
  }

  /** The order limits and flags (domain/pager-order-guard.ts): one read of the page's last day, then the order or, at most
   * once a minute per phone, one 'blocked' row. The first copy of an order id wins; a second answers 'known'. */
  async guard(input: GuardInput): Promise<GuardResult> {
    const now = input.now ?? Date.now();
    const newId = input.newId ?? (() => crypto.randomUUID());
    const orderId = input.orderId ?? newId();
    if ((await this.sql.all("SELECT 1 AS x FROM order_book WHERE id=?", orderId)).length) return { ok: false, reason: "known" };
    const table = tableKey(input.table);
    const { tableWaitingMax, phoneGapMinutes } = orderLimitsOrDefault(input.limits);
    const deviceGapMs = phoneGapMinutes * 60_000;
    const address = input.address ?? null;
    const byAddress = input.newDevice ? address : null;
    const deviceSince = now - deviceGapMs, waitingSince = now - waitingWindowMs, repeatSince = now - repeatWindowMs, addressSince = now - addressFlagWindowMs;
    const rows = await this.sql.all<Row>(`SELECT table_key,device_key,state,created_at,repeat_key,ip_key,guest_cancelled FROM order_book
      WHERE page_id=? AND created_at>?`, this.pageId, now - flagWindowMs);
    let lastDevice: number | null = null, oldestWaiting: number | null = null, lastBlocked: number | null = null;
    let tableWaiting = 0, ignored = 0, blocked = 0, repeats = 0, addressIgnored = 0, addressBlocked = 0, cancelled = 0, addressCancelled = 0;
    // the order's number of the day: the page's orders since its local midnight, counted from the same read
    const zone = input.timeZone || await this.timeZone();
    const today = dayIn(now, zone);
    let todays = 0;
    for (const row of rows) {
      const at = Number(row.created_at);
      if (row.state !== "blocked" && dayIn(at, zone) === today) todays += 1;
      const mine = row.device_key === input.device;
      const fromAddress = byAddress !== null && row.ip_key === byAddress && at > addressSince;
      const guestCancelled = row.state === "done" && Number(row.guest_cancelled) === 1;
      if (mine && row.state !== "blocked" && at > deviceSince) lastDevice = Math.max(lastDevice ?? at, at);
      if (row.table_key === table && row.state === "waiting" && at > waitingSince) { tableWaiting += 1; oldestWaiting = Math.min(oldestWaiting ?? at, at); }
      if (mine && row.state === "ignored") ignored += 1;
      if (mine && row.state === "blocked") { blocked += 1; if (at > now - blockedLogGapMs) lastBlocked = at; }
      if (input.repeatKey && row.table_key === table && row.repeat_key === input.repeatKey && row.state !== "blocked" && at > repeatSince) repeats += 1;
      if (fromAddress && row.state === "ignored") addressIgnored += 1;
      if (fromAddress && row.state === "blocked") addressBlocked += 1;
      if (mine && guestCancelled && at > addressSince) cancelled += 1;
      if (fromAddress && guestCancelled) addressCancelled += 1;
    }
    if (lastDevice === null && tableWaiting < tableWaitingMax) {
      await this.insert(now, { id: orderId, table, device: input.device, state: "waiting", repeatKey: input.repeatKey ?? null, address,
        groupMembers: input.groupMembers ?? null, claim: input.claim ?? null, stampTotalMinor: input.stampTotalMinor ?? null,
        readyInMinutes: input.readyInMinutes ?? null, push: input.push ?? null, orderNo: todays + 1 });
      await this.keepZone(input.timeZone);
      const flagged = ignored >= flagAfterIgnored || blocked >= flagAfterBlocked || addressIgnored >= flagAfterIgnored || addressBlocked >= flagAfterBlocked
        || cancelled >= flagAfterCancelled || addressCancelled >= flagAfterCancelled;
      return { ok: true, orderId, flagged, repeat: repeats > 0, orderNo: todays + 1 };
    }
    // Only when the order was refused, and at most once a minute per phone, so a script hammering the page writes little.
    if (lastBlocked === null) await this.insert(now, { id: newId(), table, device: input.device, state: "blocked", address });
    if (lastDevice !== null) return { ok: false, reason: "device", retryAfterSeconds: Math.max(1, Math.ceil((lastDevice + deviceGapMs - now) / 1000)) };
    return { ok: false, reason: "table", retryAfterSeconds: Math.max(1, Math.ceil(((oldestWaiting ?? now) + waitingWindowMs - now) / 1000)) };
  }

  /** A guest's order brought in by a waiter's scan: no limits, the first copy of an id wins ('already', or 'cancelled'
   * when the guest cancelled it). The claim, when the order carries a number, goes on the same row. */
  async takeScanned(input: { table: string; device: string; orderId: string; now?: number; claim?: OrderClaim | null; timeZone?: string | null; stampTotalMinor?: number | null;
    readyInMinutes?: number | null }): Promise<"taken" | "already" | "cancelled"> {
    const found = await this.sql.all<{ cancelled: number }>("SELECT guest_cancelled AS cancelled FROM order_book WHERE id=?", input.orderId);
    if (found.length) return Number(found[0]!.cancelled) === 1 ? "cancelled" : "already";
    await this.insert(input.now ?? Date.now(), { id: input.orderId, table: tableKey(input.table), device: input.device, state: "waiting", claim: input.claim ?? null,
      stampTotalMinor: input.stampTotalMinor ?? null, readyInMinutes: input.readyInMinutes ?? null });
    await this.keepZone(input.timeZone);
    return "taken";
  }

  /** The ring reached no phone: the order never happened (its claims go with its row). */
  async release(orderId: string): Promise<void> {
    await this.sql.run("DELETE FROM order_book WHERE id=? AND page_id=? AND state='waiting' AND claim_stamped_at IS NULL", orderId, this.pageId);
  }

  /** Whether this order was taken from this phone (its device key) or, for a phone whose cookie never arrived, from this
   * address: a retry of it gets the order's answer again (routes/pager.ts), and anyone else's copy of the id gets nothing. */
  async sentBy(orderId: string, by: { device: string } | { address: string }): Promise<boolean> {
    const [column, key] = "device" in by ? ["device_key", by.device] : ["ip_key", by.address];
    return (await this.sql.all(`SELECT 1 AS x FROM order_book WHERE id=? AND page_id=? AND state<>'blocked' AND ${column}=?`, orderId, this.pageId, key)).length > 0;
  }

  /** Confirm ('done', the first wins) or mark fake ('ignore'), as domain/pager-order-guard.ts describes. */
  async mark(orderId: string, action: "done" | "ignore", by = "", now = Date.now(), readyToo = false): Promise<MarkResult> {
    if (action === "ignore") {
      const changed = await this.sql.run("UPDATE order_book SET state='ignored' WHERE id=? AND page_id=? AND state IN ('waiting','done','ignored') AND guest_cancelled=0",
        orderId, this.pageId);
      return changed > 0 ? { ok: true } : { ok: false };
    }
    // The confirm answers whether the order holds a claim not yet stamped, so the route can stamp it in the same request
    // (owner, Dec 20: the stamp comes with the confirm) without a second read here. "Ready now" (readyToo) confirms and
    // marks it ready in the same write, and answers the guest's push subscription to notify.
    const confirmed = await this.sql.all<{ claim: number; grp: number; push: string | null }>(`UPDATE order_book SET state='done',closed_by=?,closed_at=?,
      ready_at=CASE WHEN ?=1 THEN ? ELSE ready_at END WHERE id=? AND page_id=? AND state IN ('waiting','ignored')
      RETURNING (claim_key IS NOT NULL AND claim_stamped_at IS NULL) AS claim, (group_members IS NOT NULL) AS grp, guest_push AS push`,
    by.slice(0, 40), now, readyToo ? 1 : 0, now, orderId, this.pageId);
    if (confirmed[0]) {
      const ready = readyToo ? { push: confirmed[0].push ?? null } : {};
      return Number(confirmed[0].claim) === 1 ? { ok: true, claim: { group: Number(confirmed[0].grp) === 1 }, ...ready } : { ok: true, ...ready };
    }
    const row = (await this.sql.all<{ state: string; closed_by: string | null; guest_cancelled: number; staff_cancelled: number | null }>(
      "SELECT state,closed_by,guest_cancelled,staff_cancelled_at AS staff_cancelled FROM order_book WHERE id=? AND page_id=?", orderId, this.pageId))[0];
    if (row?.state !== "done") return { ok: false };
    return { ok: true, already: { by: row.closed_by ?? "", guestCancelled: Number(row.guest_cancelled) === 1, ...(row.staff_cancelled != null ? { staffCancelled: true } : {}) } };
  }

  /** The guest page's view. An order staff ignored reads 'ignored', so the guest's page clears it and says they can call
   * if it was a mistake (owner, 2026-12-14; it read 'waiting' before). Staff can still confirm it, which then reads 'confirmed'. */
  async state(orderId: string): Promise<GuestOrderState | null> {
    const row = (await this.sql.all<{ state: string; guest_cancelled: number }>("SELECT state,guest_cancelled FROM order_book WHERE id=? AND page_id=?", orderId, this.pageId))[0];
    if (!row || row.state === "blocked") return null;
    if (row.state === "ignored") return "ignored";
    if (row.state !== "done") return "waiting";
    return Number(row.guest_cancelled) === 1 ? "cancelled" : "confirmed";
  }

  /** The guest pager's view (GuestOrderView): one read of the order's row. */
  async view(orderId: string): Promise<GuestOrderView | null> {
    const row = (await this.sql.all<{ state: string; guest_cancelled: number; closed_at: number | null; ready_at: number | null; ready_in: number | null;
      order_no: number | null; stamped: string | null; staff_cancelled: number | null }>(`SELECT state,guest_cancelled,closed_at,ready_at,ready_in_minutes AS ready_in,
      order_no,claim_stamped_at AS stamped,staff_cancelled_at AS staff_cancelled FROM order_book WHERE id=? AND page_id=?`, orderId, this.pageId))[0];
    if (!row || row.state === "blocked") return null;
    const extra = { ...(row.ready_in ? { readyInMinutes: Number(row.ready_in) } : {}), ...(row.order_no ? { orderNo: Number(row.order_no) } : {}) };
    if (row.state === "ignored") return { state: "ignored", ...extra };
    if (row.state !== "done") return { state: "waiting", ...extra };
    if (Number(row.guest_cancelled) === 1) return { state: "cancelled", ...extra };
    const confirmedAt = row.closed_at === null ? {} : { confirmedAt: Number(row.closed_at) };
    if (row.staff_cancelled != null) return { state: "cancelled", staffCancelled: true, ...confirmedAt, ...extra };
    const stamped = row.stamped ? { stamped: true } : {};
    if (row.ready_at != null) return { state: "ready", readyAt: Number(row.ready_at), ...confirmedAt, ...stamped, ...extra };
    return { state: "confirmed", ...confirmedAt, ...stamped, ...extra };
  }

  /** Staff marked a confirmed order ready (the guest's pager): one write, which also answers the guest's push subscription.
   * An order already ready answers `already` and writes nothing. */
  async ready(orderId: string, now = Date.now()): Promise<ReadyResult> {
    const rows = await this.sql.all<{ push: string | null }>(`UPDATE order_book SET ready_at=? WHERE id=? AND page_id=? AND state='done' AND guest_cancelled=0
      AND staff_cancelled_at IS NULL AND ready_at IS NULL RETURNING guest_push AS push`, now, orderId, this.pageId);
    if (rows[0]) return { ok: true, push: rows[0].push ?? null, readyAt: now };
    const row = (await this.sql.all<{ ready_at: number | null }>("SELECT ready_at FROM order_book WHERE id=? AND page_id=? AND staff_cancelled_at IS NULL AND guest_cancelled=0",
      orderId, this.pageId))[0];
    return row?.ready_at != null ? { ok: true, already: true, readyAt: Number(row.ready_at) } : { ok: false };
  }

  /** The guest allowed notifications after sending: keeps its subscription on the order until it is ready. One write. */
  async savePush(orderId: string, push: string): Promise<boolean> {
    return (await this.sql.run(`UPDATE order_book SET guest_push=? WHERE id=? AND page_id=? AND state IN ('waiting','done') AND guest_cancelled=0
      AND staff_cancelled_at IS NULL AND ready_at IS NULL`, push, orderId, this.pageId)) > 0;
  }

  /** The card key of the order's stamp, while the order holds it (not cancelled): the guest's reward code is given only to
   * the order that was stamped (routes/pager.ts, the loyalty card route). */
  async stampedClaim(orderId: string): Promise<string | null> {
    const row = (await this.sql.all<{ key: string | null }>(`SELECT claim_key AS key FROM order_book WHERE id=? AND page_id=? AND claim_stamped_at IS NOT NULL
      AND guest_cancelled=0 AND staff_cancelled_at IS NULL`, orderId, this.pageId))[0];
    return row?.key ?? null;
  }

  /** The guest cancelled a waiting order within guestCancelWindowMs: it closes as cancelled, and in the same write its
   * claims not yet stamped go (its own and its group guests'), so no stamp tap can stamp it. Otherwise the order's state. */
  async cancel(orderId: string, now = Date.now()): Promise<CancelResult> {
    const rows = await this.sql.all<{ table_key: string }>(`UPDATE order_book SET state='done',guest_cancelled=1,closed_at=?,group_members=NULL,
      claim_key=CASE WHEN claim_stamped_at IS NULL THEN NULL ELSE claim_key END WHERE id=? AND page_id=? AND state='waiting' AND created_at>? RETURNING table_key`,
    now, orderId, this.pageId, now - guestCancelWindowMs);
    return rows[0] ? { cancelled: { table: rows[0].table_key } } : { state: await this.state(orderId) };
  }

  /** A table order without a number: staff typed the guest's number. Only on an order that reached staff since `sinceMs`
   * (not refused, not marked fake, not cancelled) and has no claim yet, so one order still gives one stamp. */
  async claimByPhone(orderId: string, claim: OrderClaim, sinceMs: number): Promise<boolean> {
    return (await this.sql.run(`UPDATE order_book SET claim_key=?,claim_last3=?,claim_first_name=? WHERE id=? AND page_id=? AND state IN ('waiting','done')
      AND guest_cancelled=0 AND staff_cancelled_at IS NULL AND created_at>=? AND claim_key IS NULL`, claim.key, claim.last3, claim.firstName, orderId, this.pageId, sinceMs)) > 0;
  }

  /** Takes the order's claim for a stamp (one write, so two taps at once give one stamp), or says why not. `stampKey` is
   * the stamp's idempotency key, kept so a staff cancel finds the stamps. A staff-cancelled order is never taken. */
  async takeClaim(orderId: string, sinceMs: number, at: string, stampKey: string | null = null): Promise<TakeClaimResult> {
    const taken = await this.sql.all<{ claim_key: string; claim_last3: string; claim_first_name: string | null; total: number | null }>(`UPDATE order_book SET claim_stamped_at=?,stamp_key=?
      WHERE id=? AND page_id=? AND claim_key IS NOT NULL AND claim_stamped_at IS NULL AND staff_cancelled_at IS NULL AND created_at>=?
      RETURNING claim_key,claim_last3,claim_first_name,stamp_total_minor AS total`,
    at, stampKey, orderId, this.pageId, sinceMs);
    if (taken[0]) return { claim: { key: taken[0].claim_key, last3: taken[0].claim_last3, firstName: taken[0].claim_first_name },
      totalMinor: taken[0].total === null || taken[0].total === undefined ? null : Number(taken[0].total) };
    const row = (await this.sql.all<{ stamped: string | null; cancelled: number; staff_cancelled: number | null; created_at: number }>(
      "SELECT claim_stamped_at AS stamped,guest_cancelled AS cancelled,staff_cancelled_at AS staff_cancelled,created_at FROM order_book WHERE id=? AND page_id=?", orderId, this.pageId))[0];
    if (row?.stamped && Number(row.created_at) >= sinceMs) return { refused: "already_stamped" };
    return { refused: Number(row?.cancelled) === 1 || row?.staff_cancelled != null ? "order_cancelled" : "order_not_found" };
  }

  /** The stamp was refused: the claim can be taken again. */
  async handBack(orderId: string, at: string): Promise<void> {
    await this.sql.run("UPDATE order_book SET claim_stamped_at=NULL,stamp_key=NULL WHERE id=? AND page_id=? AND claim_stamped_at=?", orderId, this.pageId, at);
  }

  /** A retry of a stamp already given (same idempotency key): the order stays taken. */
  async keepStamped(orderId: string, at: string): Promise<void> {
    await this.sql.run("UPDATE order_book SET claim_stamped_at=? WHERE id=? AND page_id=? AND claim_stamped_at IS NULL", at, orderId, this.pageId);
  }

  /** The stamp was written: a waiting order is done (staff need no second tap), and its group guests not approved can
   * never be stamped now, so they go with the same write. */
  async finishStamp(orderId: string, by: string, now = Date.now()): Promise<void> {
    await this.sql.run("UPDATE order_book SET state='done',closed_by=?,closed_at=?,group_members=NULL WHERE id=? AND page_id=? AND state='waiting'",
      by.slice(0, 40), now, orderId, this.pageId);
  }

  /** Takes the first `limit` group guests' claims off the order's row (the caller holds the order's own claim, so no other
   * tap takes them at the same time); putBackGroup returns them when their stamps were not written. */
  async takeGroup(orderId: string, limit: number): Promise<unknown[]> {
    const row = (await this.sql.all<{ members: string | null }>("SELECT group_members AS members FROM order_book WHERE id=? AND page_id=?", orderId, this.pageId))[0];
    const stored = parseList(row?.members);
    if (!stored.length || limit <= 0) return [];
    const rest = stored.slice(limit);
    await this.sql.run("UPDATE order_book SET group_members=? WHERE id=? AND page_id=?", rest.length ? JSON.stringify(rest) : null, orderId, this.pageId);
    return stored.slice(0, limit);
  }

  async putBackGroup(orderId: string, members: unknown[]): Promise<void> {
    if (!members.length) return;
    const row = (await this.sql.all<{ members: string | null }>("SELECT group_members AS members FROM order_book WHERE id=? AND page_id=?", orderId, this.pageId))[0];
    if (!row) return;
    await this.sql.run("UPDATE order_book SET group_members=? WHERE id=? AND page_id=?", JSON.stringify([...members, ...parseList(row.members)]), orderId, this.pageId);
  }

  /**
   * Staff cancel an order they confirmed (owner, Dec 20: a delivery the guest never took), within the window from
   * `sinceMs`. One write closes it to any later stamp: the claim goes unless it was stamped, and its group guests' claims
   * go. The row stays: it still counts in the nightly orders and busiest hours (owner, Dec 20). A second cancel answers
   * again, with the stamp still on the order, so the caller can try taking it back again.
   */
  async staffCancel(orderId: string, by: string, sinceMs: number, now = Date.now()): Promise<StaffCancelResult> {
    type Found = { stamp_key: string | null; claim_key: string | null; stamped: string | null };
    const stampOf = (row: Found): CancelledStamp | null => row.stamped ? { key: row.stamp_key ?? null, claimKey: row.claim_key ?? null, at: row.stamped } : null;
    const changed = await this.sql.all<Found>(`UPDATE order_book SET staff_cancelled_at=?,staff_cancelled_by=?,group_members=NULL,
      claim_key=CASE WHEN claim_stamped_at IS NULL THEN NULL ELSE claim_key END
      WHERE id=? AND page_id=? AND state='done' AND guest_cancelled=0 AND staff_cancelled_at IS NULL AND created_at>=?
      RETURNING stamp_key,claim_key,claim_stamped_at AS stamped`, now, by.slice(0, 40), orderId, this.pageId, sinceMs);
    if (changed[0]) return { ok: true, again: false, stamp: stampOf(changed[0]) };
    const row = (await this.sql.all<Found & { state: string; guest_cancelled: number; staff_cancelled: number | null; created_at: number }>(
      `SELECT state,guest_cancelled,staff_cancelled_at AS staff_cancelled,created_at,stamp_key,claim_key,claim_stamped_at AS stamped
      FROM order_book WHERE id=? AND page_id=?`, orderId, this.pageId))[0];
    if (!row || row.state === "blocked" || Number(row.created_at) < sinceMs) return { ok: false, reason: "order_not_found" };
    if (row.staff_cancelled != null) return { ok: true, again: true, stamp: stampOf(row) };
    if (Number(row.guest_cancelled) === 1) return { ok: false, reason: "guest_cancelled" };
    return { ok: false, reason: "not_confirmed" };
  }

  /** The cancelled order's stamps were all taken back: it no longer counts as stamped, and can never be stamped again. */
  async stampRemoved(orderId: string): Promise<void> {
    await this.sql.run("UPDATE order_book SET claim_stamped_at=NULL,stamp_key=NULL,claim_key=NULL WHERE id=? AND page_id=? AND staff_cancelled_at IS NOT NULL",
      orderId, this.pageId);
  }

  /** The page's time zone as orders last gave it. */
  async timeZone(): Promise<string> {
    if (this.zone === null) this.zone = (await this.sql.all<{ value: string }>("SELECT value FROM order_book_meta WHERE name=?", `zone:${this.pageId}`))[0]?.value ?? "";
    return this.zone || ZONE;
  }

  /**
   * The nightly totals: every whole local day (the page's time zone) after the saved checkpoint that has rows, written to
   * D1's page_order_days (one row per page a day), then the checkpoint. A day is counted again from its rows on a second
   * run, never added to, so running twice counts nothing twice. Stamps count on the order's day as they stand at the run.
   * An order staff cancelled stays in its day's orders, confirmed and busiest hours (owner, Dec 20); only its stamp stops
   * counting once taken back (stampRemoved).
   * Returns the days written.
   */
  async nightly(db: D1Database, now = Date.now()): Promise<DayTotals[]> {
    const zone = await this.timeZone();
    const today = dayIn(now, zone);
    const checkpointName = `rolled_up:${this.pageId}`;
    const checkpoint = (await this.sql.all<{ value: string }>("SELECT value FROM order_book_meta WHERE name=?", checkpointName))[0]?.value ?? "";
    const rows = await this.sql.all<{ state: string; table_key: string; created_at: number; closed_at: number | null; guest_cancelled: number; stamped: string | null }>(
      "SELECT state,table_key,created_at,closed_at,guest_cancelled,claim_stamped_at AS stamped FROM order_book WHERE page_id=?", this.pageId);
    const days = new Map<string, DayTotals & { waits: number[] }>();
    for (const row of rows) {
      const at = Number(row.created_at);
      const day = dayIn(at, zone);
      if (day >= today || day <= checkpoint) continue;
      let totals = days.get(day);
      if (!totals) {
        totals = { day, orders: 0, confirmed: 0, cancelled: 0, ignored: 0, blocked: 0, dineIn: 0, delivery: 0, pickup: 0, stamped: 0,
          byHour: new Array<number>(24).fill(0), medianConfirmSeconds: null, waits: [] };
        days.set(day, totals);
      }
      if (row.state === "blocked") { totals.blocked += 1; continue; }
      totals.orders += 1;
      totals.byHour[hourIn(at, zone)]! += 1;
      if (row.table_key.startsWith("D:")) totals.delivery += 1; else if (row.table_key.startsWith("P:")) totals.pickup += 1; else totals.dineIn += 1;
      if (row.state === "ignored") totals.ignored += 1;
      else if (row.state === "done" && Number(row.guest_cancelled) === 1) totals.cancelled += 1;
      else if (row.state === "done") { totals.confirmed += 1; if (row.closed_at != null) totals.waits.push(Number(row.closed_at) - at); }
      if (row.stamped) totals.stamped += 1;
    }
    const written = [...days.values()].sort((a, b) => a.day.localeCompare(b.day)).map(({ waits, ...totals }) => {
      waits.sort((a, b) => a - b);
      return { ...totals, medianConfirmSeconds: waits.length ? Math.round(waits[Math.floor(waits.length / 2)]! / 1000) : null };
    });
    if (written.length) {
      const at = new Date(now).toISOString();
      await db.batch(written.map((t) => db.prepare(`INSERT INTO page_order_days (page_id,day,orders,confirmed,cancelled,ignored,blocked,dine_in,delivery,pickup,stamped,
          by_hour,median_confirm_seconds,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(page_id,day) DO UPDATE SET orders=excluded.orders,confirmed=excluded.confirmed,cancelled=excluded.cancelled,ignored=excluded.ignored,
          blocked=excluded.blocked,dine_in=excluded.dine_in,delivery=excluded.delivery,pickup=excluded.pickup,stamped=excluded.stamped,by_hour=excluded.by_hour,
          median_confirm_seconds=excluded.median_confirm_seconds,updated_at=excluded.updated_at`)
        .bind(this.pageId, t.day, t.orders, t.confirmed, t.cancelled, t.ignored, t.blocked, t.dineIn, t.delivery, t.pickup, t.stamped,
          JSON.stringify(t.byHour), t.medianConfirmSeconds, at)));
    }
    // The checkpoint is yesterday once every day before today is written, so a later run starts after it.
    const yesterday = dayIn(now - 86_400_000, zone) < today ? dayIn(now - 86_400_000, zone) : "";
    if (yesterday && yesterday > checkpoint) {
      await this.sql.run("INSERT INTO order_book_meta (name,value) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value", checkpointName, yesterday);
    }
    return written;
  }

  /** Removes rows older than `beforeMs` (retention: guardRetentionMs). Returns how many went. */
  async prune(beforeMs: number): Promise<number> {
    return this.sql.run("DELETE FROM order_book WHERE page_id=? AND created_at<?", this.pageId, beforeMs);
  }

  /** Whether the page has any row left (the object stops waking itself when it has none). */
  async hasRows(): Promise<boolean> {
    return (await this.sql.all("SELECT 1 AS x FROM order_book WHERE page_id=? LIMIT 1", this.pageId)).length > 0;
  }
}

function parseList(json: string | null | undefined): unknown[] {
  try {
    const value: unknown = json ? JSON.parse(json) : [];
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

const dayFormats = new Map<string, Intl.DateTimeFormat>();
const hourFormats = new Map<string, Intl.DateTimeFormat>();
function format(cache: Map<string, Intl.DateTimeFormat>, zone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  let found = cache.get(zone);
  if (!found) {
    try { found = new Intl.DateTimeFormat("en-CA", { timeZone: zone, ...options }); } catch { found = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", ...options }); }
    cache.set(zone, found);
  }
  return found;
}
/** The local day (YYYY-MM-DD) of a time in a time zone. */
export const dayIn = (ms: number, zone: string) => format(dayFormats, zone, { year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
/** The local hour (0 to 23) of a time in a time zone. */
export function hourIn(ms: number, zone: string): number {
  const hour = Number(format(hourFormats, zone, { hour: "2-digit", hourCycle: "h23" }).format(ms));
  return Number.isInteger(hour) && hour >= 0 && hour < 24 ? hour : 0;
}

/** The next nightly run: 15 minutes after the coming local midnight in the page's time zone. */
export function nextNightlyRun(now: number, zone: string): number {
  const today = dayIn(now, zone);
  // walk hour by hour to the first hour of the next local day, then back to its start by minutes (time zones step at most
  // an hour around a clock change, so this lands on the local midnight)
  let at = now + 3_600_000 - (now % 3_600_000);
  while (dayIn(at, zone) === today) at += 3_600_000;
  while (dayIn(at - 60_000, zone) !== today) at -= 60_000;
  return at + 15 * 60_000;
}

const migrated = new WeakSet<D1Database>();
type OrderBookEnv = { DB: D1Database; ORDER_BOOK?: DurableObjectNamespace | undefined };

/** The RPC methods of order-book-object.ts, each taking the page id first. */
type OrderBookRpc = { [K in keyof OrderBookApi]: (pageId: string, ...args: Parameters<OrderBookApi[K]>) => ReturnType<OrderBookApi[K]> };

/**
 * One page's orders: the page's Durable Object when the Worker has the ORDER_BOOK binding (staging, production, the demo
 * and local dev), otherwise the same rules on D1 (the tests).
 */
export function orderBook(env: OrderBookEnv, pageId: string): OrderBookApi {
  if (env.ORDER_BOOK) {
    const stub = env.ORDER_BOOK.get(env.ORDER_BOOK.idFromName(pageId)) as unknown as OrderBookRpc;
    return new Proxy({} as OrderBookApi, {
      // "then" stays undefined, so the object is never taken for a promise
      get: (_target, name: string) => name === "then" ? undefined : (...args: unknown[]) => (stub[name as keyof OrderBookRpc] as (...all: unknown[]) => unknown)(pageId, ...args),
    });
  }
  const sql = d1OrderSql(env.DB);
  const book = new OrderBook(sql, pageId);
  const ready = migrated.has(env.DB) ? Promise.resolve() : migrateOrderBook(sql).then(() => { migrated.add(env.DB); });
  return new Proxy(book, {
    get: (target, name: string) => {
      const method = target[name as keyof OrderBook];
      return typeof method === "function" ? async (...args: unknown[]) => { await ready; return (method as (...all: unknown[]) => unknown).apply(target, args); } : method;
    },
  });
}
