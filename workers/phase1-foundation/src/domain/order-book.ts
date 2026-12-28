// Owns one page's guest orders as staff and the guest see them: the order limits and spam flags, the order's loyalty
// claim (the order's phone, for the one-tap stamp) and its group guests' claims, confirm and fake marks, the guest's
// status and cancel, the page's order history rows and its nightly order totals (order-book-nightly.ts). Phase 3 cost plan: the rows live in a Durable Object per page
// (order-book-object.ts, owned by the staff Worker), so an order writes no D1 row; the claim rides on the order's own row.
// The same class runs on D1 when the Worker has no ORDER_BOOK binding (the tests), where one table holds every page.
// A row also carries the order's record (domain/order-records.ts: items, prices, name and number), for the café's history.
// The limits and flags read only keys (domain/pager-order-guard.ts) and the claim's keyed phone hash, never the record.
// Rules and their windows stay in domain/pager-order-guard.ts; the stamp itself in loyalty-order-stamp.ts.
import type { D1Database, DurableObjectNamespace } from "@cloudflare/workers-types";
import { d1OrderSql, migrateOrderBook, type OrderSql } from "./order-book-schema";
import { orderLimitsOrDefault } from "./order-limits";
import type { StampNote } from "./loyalty-win";
import * as made from "./order-book-made";
import { friendsStamped, type StampedFriend } from "./order-book-friends";
import * as later from "./order-book-later";
import type { LaterTimes } from "./order-later";
import { writeRow } from "./order-book-row";
import * as gifts from "./order-book-gift";
import { writeDays, type DayTotals } from "./order-book-nightly";
import { HISTORY_COLUMNS, recordText, savedOrder, type HistoryRow, type OrderRecord, type OrderSale, type SavedOrder } from "./order-records";
import {
  addressFlagWindowMs, flagAfterBlocked, flagAfterCancelled, flagAfterIgnored, flagWindowMs, guestCancelWindowMs, repeatWindowMs,
  tableKey, waitingWindowMs, type GuardResult, type MarkResult,
} from "./pager-order-guard";

export { d1OrderSql, migrateOrderBook, ORDER_BOOK_SCHEMA_VERSION, type OrderSql } from "./order-book-schema";
export type { DayTotals } from "./order-book-nightly";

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
  /** The guest's countdown from the confirm, in minutes (domain/late-order.ts readyInMinutes); null when no item has a time and the café's default is off. */
  readyInMinutes?: number | null;
  /** What was ordered and by whom, for the café's history. */
  record?: OrderRecord | null;
  /** An order for a later time (domain/order-later.ts). */
  later?: LaterTimes | null;
  /** The loyalty gift it uses, already held for it on the card (domain/loyalty-gift-hold.ts). */
  gift?: gifts.OrderGift | null;
};
/** What the guest's page is told: an order staff ignored reads 'ignored' (owner, 2026-12-14: the guest sees it and may call). */
export type GuestOrderState = "waiting" | "confirmed" | "cancelled" | "ignored";
export type CancelResult = { cancelled: { table: string }; gift?: gifts.OrderGift } | { state: GuestOrderState | null };
/** totalMinor: the order's stampTotalMinor (null when the order had no server price, or was stored before Dec 19). */
/** giftCard: the card whose gift the order uses (loyalty-win.ts stampNote). */
export type TakeClaimResult = { claim: OrderClaim; totalMinor: number | null; giftCard?: string } | { refused: "already_stamped" | "order_cancelled" | "order_not_found" };
/** Staff's Confirm that also stamps: how the order closed, and its claim taken for the stamp (or why there is none). */
export type ConfirmResult = { mark: MarkResult; taken: TakeClaimResult | { refused: "no_number" } | null };
/** The guest page's status answer: `soon` while the stamp of a just confirmed order is still being written. A confirmed order adds how
 * long ago it was confirmed (`made`, ms, so the phone's clock does not matter), its countdown (`in`, minutes) and, once staff marked
 * it, how long ago it was ready (`ready`, ms). `by: "staff"`: staff cancelled it after confirming. `held`: its stamp still stands though
 * there is no count to show; an order that had one and has neither lost it (Undo, a staff cancel). `due`: the later time the guest asked
 * for (ms); while `booked`, nobody started on it, and there is no `made` or `in`. Once started, `made` counts from the start. */
export type GuestOrderView = { state: GuestOrderState; due?: number; booked?: true; soon?: true; note?: StampNote; made?: number; in?: number; ready?: number; by?: "staff"; held?: true;
  /** What became of the order's loyalty gift; `total`, only when it was gone by the confirm: what the guest pays, in minor units. */ gift?: gifts.GiftEnd; total?: number };

/** What every caller of one page's orders uses: the object's RPC stub and the class below have the same methods. */
export interface OrderBookApi {
  /** The lines of one order of this page that still waits, or came since `sinceMs`; null for any other. Lines only: no name, number or address. */
  lines(orderId: string, sinceMs: number): Promise<OrderSale["items"] | null>;
  guard(input: GuardInput): Promise<GuardResult>;
  takeScanned(input: { table: string; device: string; orderId: string; now?: number; claim?: OrderClaim | null; timeZone?: string | null; stampTotalMinor?: number | null;
    readyInMinutes?: number | null; record?: OrderRecord | null; gift?: gifts.OrderGift | null }): Promise<"taken" | "already" | "cancelled">;
  release(orderId: string): Promise<void>;
  /** "unrung": the order book object also says the order rang no phone and is still unanswered. */
  sentBy(orderId: string, by: { device: string } | { address: string }): Promise<boolean | "unrung">;
  mark(orderId: string, action: "done" | "ignore", by?: string, now?: number): Promise<MarkResult>;
  state(orderId: string): Promise<GuestOrderState | null>;
  cancel(orderId: string, now?: number): Promise<CancelResult>;
  claimByPhone(orderId: string, claim: OrderClaim, sinceMs: number): Promise<boolean>;
  takeClaim(orderId: string, sinceMs: number, at: string): Promise<TakeClaimResult>;
  confirm(orderId: string, by: string, sinceMs: number, at: string, now?: number): Promise<ConfirmResult>;
  guestView(orderId: string, device: string | null, now?: number): Promise<GuestOrderView | null>;
  handBack(orderId: string, at: string): Promise<void>;
  keepStamped(orderId: string, at: string): Promise<void>;
  finishStamp(orderId: string, by: string, now?: number, note?: StampNote | null): Promise<void>;
  dropClaim(orderId: string, key: string): Promise<void>;
  takeGroup(orderId: string, limit: number): Promise<unknown[]>;
  closeGroup(orderId: string, limit: number): Promise<unknown[]>;
  putBackGroup(orderId: string, members: unknown[]): Promise<void>;
  /** The group guests whose stamps were written, by the codes they showed: their phones get the news (order-book-friends.ts). */
  friendsStamped(orderId: string, friends: StampedFriend[]): Promise<void>;
  ready(orderId: string, now?: number): Promise<made.ReadyResult>;
  received(orderId: string, device: string, now?: number): Promise<made.ReceivedAnswer>;
  marks(sinceMs: number): Promise<made.OrderMarks>;
  staffView(orderId: string): Promise<made.StaffView | null>;
  savePush(orderId: string, device: string, push: string): Promise<boolean>;
  staffCancel(orderId: string, by: string, sinceMs: number, now?: number): Promise<made.StaffCancelResult>;
  stampRemoved(orderId: string): Promise<void>;
  /** Booked orders until the guest has them, soonest start first; `soon`: only those to start within a day, and how many come after. */
  booked(now?: number, soon?: boolean): Promise<later.BookedList>;
  start(orderId: string, by: string, now?: number): Promise<later.StartResult>;
  gift(orderId: string): Promise<{ gift: gifts.OrderGift; confirmed: boolean } | null>;
  settleGift(orderId: string, end: gifts.GiftEnd, note?: StampNote | null): Promise<void>;
  /** Every order still on a row (the last two days), for the owner's history. */
  history(): Promise<SavedOrder[]>;
}

type Row = { table_key: string; device_key: string; state: string; created_at: number; repeat_key: string | null; ip_key: string | null; guest_cancelled: number };
const blockedLogGapMs = 60_000;
/** A confirmed order whose claim is taken but has no note yet is being stamped for at most this long. */
const stampingMs = 10_000;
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
    address?: string | null; groupMembers?: string | null; claim?: OrderClaim | null; stampTotalMinor?: number | null; readyInMinutes?: number | null; scanned?: 1;
    record?: OrderRecord | null; later?: LaterTimes | null | undefined; gift?: gifts.OrderGift | null }): Promise<void> {
    const claim = values.claim ?? null;
    const total = Number.isSafeInteger(values.stampTotalMinor) && values.stampTotalMinor! >= 0 ? values.stampTotalMinor! : null;
    await writeRow(this.sql, { k: await this.nextKey(now), id: values.id, page_id: this.pageId, table_key: values.table, device_key: values.device, state: values.state, created_at: now,
      repeat_key: values.repeatKey ?? null, ip_key: values.address ?? null, group_members: values.groupMembers ?? null, claim_key: claim?.key ?? null, claim_last3: claim?.last3 ?? null,
      claim_first_name: claim?.firstName ?? null, stamp_total_minor: total, ready_in_minutes: made.readyMinutesOrNull(values.readyInMinutes), scanned: values.scanned ?? null, record: recordText(values.id, values.record),
      gift: gifts.giftText(values.gift), ...later.laterColumns(values.later) },
    async (createdAt) => dayIn(createdAt, await this.timeZone()) <= await this.checkpoint());
  }

  /** The order limits and flags (domain/pager-order-guard.ts): one read of the page's last day (by the time-ordered key, never below
   * created_at * 1000, so older rows are not read), then the order or, at most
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
      WHERE k>? AND page_id=? AND created_at>?`, (now - flagWindowMs) * 1000, this.pageId, now - flagWindowMs);
    let lastDevice: number | null = null, oldestWaiting: number | null = null, lastBlocked: number | null = null;
    let tableWaiting = 0, ignored = 0, blocked = 0, repeats = 0, addressIgnored = 0, addressBlocked = 0, cancelled = 0, addressCancelled = 0;
    for (const row of rows) {
      const at = Number(row.created_at);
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
      const flagged = ignored >= flagAfterIgnored || blocked >= flagAfterBlocked || addressIgnored >= flagAfterIgnored || addressBlocked >= flagAfterBlocked
        || cancelled >= flagAfterCancelled || addressCancelled >= flagAfterCancelled;
      const record = input.record && { ...input.record, sale: { ...input.record.sale, ...(flagged ? { flagged: true as const } : {}), ...(repeats > 0 ? { repeat: true as const } : {}) } };
      await this.insert(now, { id: orderId, table, device: input.device, state: "waiting", repeatKey: input.repeatKey ?? null, address,
        groupMembers: input.groupMembers ?? null, claim: input.claim ?? null, stampTotalMinor: input.stampTotalMinor ?? null,
        readyInMinutes: input.readyInMinutes ?? null, record: record ?? null, later: input.later, gift: input.gift ?? null });
      await this.keepZone(input.timeZone);
      return { ok: true, orderId, flagged, repeat: repeats > 0 };
    }
    // Only when the order was refused, and at most once a minute per phone, so a script hammering the page writes little.
    if (lastBlocked === null) await this.insert(now, { id: newId(), table, device: input.device, state: "blocked", address });
    if (lastDevice !== null) return { ok: false, reason: "device", retryAfterSeconds: Math.max(1, Math.ceil((lastDevice + deviceGapMs - now) / 1000)) };
    return { ok: false, reason: "table", retryAfterSeconds: Math.max(1, Math.ceil(((oldestWaiting ?? now) + waitingWindowMs - now) / 1000)) };
  }

  /** A guest's order brought in by a waiter's scan: no limits, the first copy of an id wins ('already', or 'cancelled'
   * when the guest cancelled it). The claim, when the order carries a number, goes on the same row. */
  async takeScanned(input: { table: string; device: string; orderId: string; now?: number; claim?: OrderClaim | null; timeZone?: string | null; stampTotalMinor?: number | null;
    readyInMinutes?: number | null; record?: OrderRecord | null; gift?: gifts.OrderGift | null }): Promise<"taken" | "already" | "cancelled"> {
    const found = await this.sql.all<{ cancelled: number }>("SELECT guest_cancelled AS cancelled FROM order_book WHERE id=?", input.orderId);
    if (found.length) return Number(found[0]!.cancelled) === 1 ? "cancelled" : "already";
    await this.insert(input.now ?? Date.now(), { id: input.orderId, table: tableKey(input.table), device: input.device, state: "waiting", claim: input.claim ?? null,
      stampTotalMinor: input.stampTotalMinor ?? null, readyInMinutes: input.readyInMinutes ?? null, scanned: 1, record: input.record ?? null, gift: input.gift ?? null });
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

  /** Confirm ('done', the first wins; it also takes back an Ignore) or mark fake ('ignore'), as domain/pager-order-guard.ts
   * describes. Ignore never takes back a Confirm: a phone that had not heard of it is told who confirmed, and nothing changes
   * (a confirmed order is called off with staffCancel). */
  async mark(orderId: string, action: "done" | "ignore", by = "", now = Date.now()): Promise<MarkResult> {
    const changed = action === "ignore"
      ? await this.sql.all<{ gift: string | null }>("UPDATE order_book SET state='ignored' WHERE id=? AND page_id=? AND state IN ('waiting','ignored') RETURNING gift", orderId, this.pageId)
      : await this.sql.all<{ gift: string | null }>(`UPDATE order_book SET state='done',closed_by=?,closed_at=?,${later.STARTED_ON_CONFIRM} WHERE id=? AND page_id=? AND state IN ('waiting','ignored') RETURNING gift`,
        by.slice(0, 40), now, now, now, orderId, this.pageId);
    if (changed[0]) return { ok: true, ...gifts.withOrderGift(changed[0].gift) };
    const row = (await this.sql.all<{ state: string; closed_by: string | null; guest_cancelled: number; staff: number | null; gift: string | null }>(
      "SELECT state,closed_by,guest_cancelled,staff_cancelled_at AS staff,gift FROM order_book WHERE id=? AND page_id=?", orderId, this.pageId))[0];
    if (row?.state !== "done") return { ok: false };
    return { ok: true, already: { by: row.closed_by ?? "", guestCancelled: Number(row.guest_cancelled) === 1, ...(row.staff ? { staffCancelled: true } : {}) }, ...gifts.withOrderGift(row.gift) };
  }

  /** The guest page's view. An order staff ignored reads 'ignored', so the guest's page clears it and says they can call
   * if it was a mistake (owner, 2026-12-14; it read 'waiting' before). Staff can still confirm it, which then reads 'confirmed'. */
  async state(orderId: string): Promise<GuestOrderState | null> {
    return (await this.guestView(orderId, null))?.state ?? null;
  }

  /** state() with what the order's stamp made of the card. The free item's code goes only to the phone that sent the order
   * (its device key; owner, Dec 22). */
  async guestView(orderId: string, device: string | null, now = Date.now()): Promise<GuestOrderView | null> {
    const row = (await this.sql.all<{ state: string; guest_cancelled: number; device_key: string; closed_at: number | null; stamped: string | null; note: string | null;
      staff: number | null; ready: number | null; minutes: number | null; due: number | null; start: number | null; created_at: number; started: number | null; gift: string | null }>(`SELECT state,guest_cancelled,device_key,closed_at,claim_stamped_at AS stamped,stamp_note AS note,
      staff_cancelled_at AS staff,ready_at AS ready,ready_in_minutes AS minutes,due_at AS due,start_at AS start,created_at,started_at AS started,gift FROM order_book WHERE id=? AND page_id=?`, orderId, this.pageId))[0];
    if (!row || row.state === "blocked") return null;
    if (row.state === "ignored") return { state: "ignored" };
    if (row.state !== "done") return { state: "waiting" };
    if (Number(row.guest_cancelled) === 1) return { state: "cancelled" };
    const gift = gifts.giftFrom(row.gift), ended = gift?.s ? { gift: gift.s, ...(gift.s === "lost" && gift.x.prices ? { total: gift.x.prices.total } : {}) } : {};
    const note = () => { const { c, ...rest } = JSON.parse(row.note!) as StampNote; return { note: { ...rest, ...(c && device === row.device_key ? { c } : {}) } }; };
    // a gift that came back with the cancel: the phone reads its count and code again
    if (row.staff) return { state: "cancelled", by: "staff", ...(row.stamped ? { held: true as const } : {}), ...ended, ...(row.note ? note() : {}) };
    const closedAt = Number(row.closed_at ?? now);
    const wanted = later.guestLater(row);
    const view: GuestOrderView = { state: "confirmed", ...wanted, ...(wanted?.booked ? {} : { made: Math.max(0, now - Math.max(closedAt, wanted ? Number(row.started ?? 0) : 0)), ...(row.minutes ? { in: Number(row.minutes) } : {}) }),
      ...(row.ready ? { ready: Math.max(0, now - Number(row.ready)) } : {}), ...ended };
    if (gift && !gift.s && now - closedAt < stampingMs) return { ...view, soon: true };
    if (!row.stamped) return row.note ? { ...view, ...note() } : view;
    if (!row.note) return { ...view, ...(now - closedAt < stampingMs ? { soon: true as const } : { held: true as const }) };
    return { ...view, ...note() };
  }

  /** The guest cancelled a waiting order within guestCancelWindowMs: it closes as cancelled, and in the same write its
   * claims not yet stamped go (its own and its group guests'), so no stamp tap can stamp it. Otherwise the order's state. */
  async cancel(orderId: string, now = Date.now()): Promise<CancelResult> {
    const rows = await this.sql.all<{ table_key: string; gift: string | null }>(`UPDATE order_book SET state='done',guest_cancelled=1,closed_at=?,group_members=NULL,
      claim_key=CASE WHEN claim_stamped_at IS NULL THEN NULL ELSE claim_key END WHERE id=? AND page_id=? AND state='waiting' AND created_at>? RETURNING table_key,gift`,
    now, orderId, this.pageId, now - guestCancelWindowMs);
    return rows[0] ? { cancelled: { table: rows[0].table_key }, ...gifts.withOrderGift(rows[0].gift) } : { state: await this.state(orderId) };
  }

  /** A table order without a number: staff typed the guest's number. Only on an order that reached staff since `sinceMs`
   * (not refused, not marked fake, not cancelled) and has no claim yet, so one order still gives one stamp. */
  async claimByPhone(orderId: string, claim: OrderClaim, sinceMs: number): Promise<boolean> {
    return (await this.sql.run(`UPDATE order_book SET claim_key=?,claim_last3=?,claim_first_name=? WHERE id=? AND page_id=? AND state IN ('waiting','done')
      AND guest_cancelled=0 AND staff_cancelled_at IS NULL AND created_at>=? AND claim_key IS NULL`, claim.key, claim.last3, claim.firstName, orderId, this.pageId, sinceMs)) > 0;
  }

  /** Takes the order's claim for a stamp (one write, so two taps at once give one stamp), or says why not. */
  async takeClaim(orderId: string, sinceMs: number, at: string): Promise<TakeClaimResult> {
    const taken = await this.sql.all<{ claim_key: string; claim_last3: string; claim_first_name: string | null; total: number | null; gift: string | null }>(`UPDATE order_book SET claim_stamped_at=?
      WHERE id=? AND page_id=? AND claim_key IS NOT NULL AND claim_stamped_at IS NULL AND staff_cancelled_at IS NULL AND created_at>=? RETURNING claim_key,claim_last3,claim_first_name,stamp_total_minor AS total,gift`,
    at, orderId, this.pageId, sinceMs);
    if (taken[0]) return { claim: { key: taken[0].claim_key, last3: taken[0].claim_last3, firstName: taken[0].claim_first_name },
      totalMinor: taken[0].total === null || taken[0].total === undefined ? null : Number(taken[0].total), ...giftCard(taken[0].gift) };
    const row = (await this.sql.all<{ stamped: string | null; cancelled: number; created_at: number }>(
      "SELECT claim_stamped_at AS stamped,(guest_cancelled=1 OR staff_cancelled_at IS NOT NULL) AS cancelled,created_at FROM order_book WHERE id=? AND page_id=?", orderId, this.pageId))[0];
    if (row?.stamped && Number(row.created_at) >= sinceMs) return { refused: "already_stamped" };
    return { refused: Number(row?.cancelled) === 1 ? "order_cancelled" : "order_not_found" };
  }

  /** Confirm with the stamp asked: mark("done") and takeClaim in one write. An order already confirmed (another phone, or a
   * retry whose answer was lost) can still take its claim: one order, one stamp, whoever's tap arrives. */
  async confirm(orderId: string, by: string, sinceMs: number, at: string, now = Date.now()): Promise<ConfirmResult> {
    const row = (await this.sql.all<{ claim_key: string | null; claim_last3: string; claim_first_name: string | null; total: number | null; stamped: string | null; gift: string | null }>(
      `UPDATE order_book SET state='done',closed_by=?,closed_at=?,${later.STARTED_ON_CONFIRM},
        claim_stamped_at=CASE WHEN claim_key IS NOT NULL AND claim_stamped_at IS NULL AND created_at>=? THEN ? ELSE claim_stamped_at END
      WHERE id=? AND page_id=? AND state IN ('waiting','ignored') RETURNING claim_key,claim_last3,claim_first_name,stamp_total_minor AS total,claim_stamped_at AS stamped,gift`,
      by.slice(0, 40), now, now, now, sinceMs, at, orderId, this.pageId))[0];
    if (row) {
      return { mark: { ok: true, ...gifts.withOrderGift(row.gift) }, taken: !row.claim_key ? { refused: "no_number" } : row.stamped !== at ? { refused: row.stamped ? "already_stamped" : "order_not_found" }
        : { claim: { key: row.claim_key, last3: row.claim_last3, firstName: row.claim_first_name }, totalMinor: row.total === null || row.total === undefined ? null : Number(row.total), ...giftCard(row.gift) } };
    }
    const mark = await this.mark(orderId, "done", by, now);
    if (!mark.ok || !("already" in mark) || mark.already.guestCancelled || mark.already.staffCancelled) return { mark, taken: null };
    const claimed = await this.sql.all("SELECT 1 AS x FROM order_book WHERE id=? AND page_id=? AND claim_key IS NOT NULL", orderId, this.pageId);
    return { mark, taken: claimed.length ? await this.takeClaim(orderId, sinceMs, at) : { refused: "no_number" } };
  }

  /** The stamp was refused: the claim can be taken again. */
  async handBack(orderId: string, at: string): Promise<void> {
    await this.sql.run("UPDATE order_book SET claim_stamped_at=NULL WHERE id=? AND page_id=? AND claim_stamped_at=?", orderId, this.pageId, at);
  }

  /** A retry of a stamp already given (same idempotency key): the order stays taken. */
  async keepStamped(orderId: string, at: string): Promise<void> {
    await this.sql.run("UPDATE order_book SET claim_stamped_at=? WHERE id=? AND page_id=? AND claim_stamped_at IS NULL", at, orderId, this.pageId);
  }

  /** The stamp was written: its note is kept, and a waiting order is done (staff need no second tap) with its group guests
   * left out gone, in the same write. An order Confirm closed keeps them for closeGroup. */
  async finishStamp(orderId: string, by: string, now = Date.now(), note: StampNote | null = null): Promise<void> {
    await this.sql.run(`UPDATE order_book SET state='done',closed_by=CASE WHEN state='waiting' THEN ? ELSE closed_by END,
      closed_at=CASE WHEN state='waiting' THEN ? ELSE closed_at END,group_members=CASE WHEN state='waiting' THEN NULL ELSE group_members END,
      started_at=CASE WHEN state='waiting' AND start_at<=? THEN ? ELSE started_at END,stamp_note=?
      WHERE id=? AND page_id=? AND state IN ('waiting','done') AND staff_cancelled_at IS NULL`, by.slice(0, 40), now, now, now, note ? JSON.stringify(note) : null, orderId, this.pageId);
  }

  /** The order's stamp was undone: its number and note go, so no tap stamps that card again and staff can type another number
   * (claimByPhone). The order stays confirmed. */
  async dropClaim(orderId: string, key: string): Promise<void> {
    await this.sql.run(`UPDATE order_book SET claim_key=NULL,claim_last3=NULL,claim_first_name=NULL,claim_stamped_at=NULL,stamp_note=NULL,friends_stamped=NULL
      WHERE id=? AND page_id=? AND claim_key=?`, orderId, this.pageId, key);
  }

  /** The first `limit` group guests' claims leave the row (the caller holds the order's own claim); putBackGroup returns them. */
  async takeGroup(orderId: string, limit: number): Promise<unknown[]> {
    const row = (await this.sql.all<{ members: string | null }>("SELECT group_members AS members FROM order_book WHERE id=? AND page_id=?", orderId, this.pageId))[0];
    const stored = parseList(row?.members);
    if (!stored.length || limit <= 0) return [];
    const rest = stored.slice(limit);
    await this.sql.run("UPDATE order_book SET group_members=? WHERE id=? AND page_id=?", rest.length ? JSON.stringify(rest) : null, orderId, this.pageId);
    return stored.slice(0, limit);
  }

  /** The group guests stamped after Confirm: the first `limit`; the rest go for good, so a retry takes no one else. */
  async closeGroup(orderId: string, limit: number): Promise<unknown[]> {
    const stamped = await this.sql.all("SELECT 1 AS x FROM order_book WHERE id=? AND page_id=? AND state='done' AND claim_stamped_at IS NOT NULL", orderId, this.pageId);
    const taken = stamped.length ? await this.takeGroup(orderId, limit) : [];
    if (taken.length) await this.sql.run("UPDATE order_book SET group_members=NULL WHERE id=? AND page_id=? AND group_members IS NOT NULL", orderId, this.pageId);
    return taken;
  }

  async putBackGroup(orderId: string, members: unknown[]): Promise<void> {
    if (!members.length) return;
    const row = (await this.sql.all<{ members: string | null }>("SELECT group_members AS members FROM order_book WHERE id=? AND page_id=?", orderId, this.pageId))[0];
    if (!row) return;
    await this.sql.run("UPDATE order_book SET group_members=? WHERE id=? AND page_id=?", JSON.stringify([...members, ...parseList(row.members)]), orderId, this.pageId);
  }

  gift(orderId: string) { return gifts.orderGift(this.sql, this.pageId, orderId); }
  settleGift(orderId: string, end: gifts.GiftEnd, note: StampNote | null = null) { return gifts.settleGift(this.sql, this.pageId, orderId, end, note); }
  friendsStamped(orderId: string, friends: StampedFriend[]) { return friendsStamped(this.sql, this.pageId, orderId, friends); }

  // after the confirm: domain/order-book-made.ts
  ready(orderId: string, now = Date.now()) { return made.ready(this.sql, this.pageId, orderId, now); }
  received(orderId: string, device: string, now = Date.now()) { return made.received(this.sql, this.pageId, orderId, device, now); }
  marks(sinceMs: number) { return made.marks(this.sql, this.pageId, sinceMs); }
  staffView(orderId: string) { return made.staffView(this.sql, this.pageId, orderId); }
  savePush(orderId: string, device: string, push: string) { return made.savePush(this.sql, this.pageId, orderId, device, push); }
  staffCancel(orderId: string, by: string, sinceMs: number, now = Date.now()) { return made.staffCancel(this.sql, this.pageId, orderId, by, sinceMs, now); }
  stampRemoved(orderId: string) { return made.stampRemoved(this.sql, this.pageId, orderId); }
  // an order for a later time: domain/order-book-later.ts
  booked(now = Date.now(), soon = false) { return later.booked(this.sql, this.pageId, now, soon); }
  bookedStep(id: string, now = Date.now()) { return later.bookedStep(this.sql, this.pageId, id, now); }
  start(orderId: string, by: string, now = Date.now()) { return later.start(this.sql, this.pageId, orderId, by, now); }
  nextReminder() { return later.nextReminder(this.sql, this.pageId); }
  takeReminders(now = Date.now()) { return later.takeReminders(this.sql, this.pageId, now); }

  async lines(orderId: string, sinceMs: number) {
    const row = (await this.sql.all<HistoryRow>(`SELECT ${HISTORY_COLUMNS} FROM order_book WHERE id=? AND page_id=? AND state<>'blocked' AND (state='waiting' OR created_at>=? OR due_at>=?)`,
      orderId, this.pageId, sinceMs, sinceMs))[0];
    return (row && savedOrder(row).sale?.items) || null;
  }

  async history(): Promise<SavedOrder[]> {
    return (await this.sql.all<HistoryRow>(`SELECT ${HISTORY_COLUMNS} FROM order_book WHERE page_id=? AND state<>'blocked'`, this.pageId)).map(savedOrder);
  }

  /** The page's time zone as orders last gave it. */
  async timeZone(): Promise<string> {
    if (this.zone === null) this.zone = (await this.sql.all<{ value: string }>("SELECT value FROM order_book_meta WHERE name=?", `zone:${this.pageId}`))[0]?.value ?? "";
    return this.zone || ZONE;
  }

  /** The last local day in the nightly totals; empty before the first run. */
  private async checkpoint(): Promise<string> {
    return (await this.sql.all<{ value: string }>("SELECT value FROM order_book_meta WHERE name=?", `rolled_up:${this.pageId}`))[0]?.value ?? "";
  }

  /**
   * The nightly write (order-book-nightly.ts): every whole local day (the page's time zone) the rows change, to D1's daily
   * totals and day packs, then the checkpoint. Running twice counts nothing twice. Returns the days written.
   */
  async nightly(db: D1Database, now = Date.now()): Promise<DayTotals[]> {
    const zone = await this.timeZone();
    const today = dayIn(now, zone);
    const checkpoint = await this.checkpoint();
    const rows = await this.sql.all<HistoryRow>(`SELECT ${HISTORY_COLUMNS} FROM order_book WHERE page_id=?`, this.pageId);
    const written = await writeDays(db, this.pageId, rows, { now, dayOf: (at) => dayIn(at, zone), hourOf: (at) => hourIn(at, zone) });
    // The checkpoint is yesterday once every day before today is written, so a later order may take over an older row.
    const yesterday = dayIn(now - 86_400_000, zone) < today ? dayIn(now - 86_400_000, zone) : "";
    if (yesterday && yesterday > checkpoint) {
      await this.sql.run("INSERT INTO order_book_meta (name,value) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value", `rolled_up:${this.pageId}`, yesterday);
    }
    return written;
  }

  /** Removes rows older than `beforeMs` (retention: guardRetentionMs), a booked order's counted from its due time. Returns how many went. */
  async prune(beforeMs: number): Promise<number> {
    return this.sql.run("DELETE FROM order_book WHERE page_id=? AND created_at<? AND (due_at IS NULL OR due_at<?)", this.pageId, beforeMs, beforeMs);
  }

  /** Whether the page has any row left (the object stops waking itself when it has none). */
  async hasRows(): Promise<boolean> {
    return (await this.sql.all("SELECT 1 AS x FROM order_book WHERE page_id=? LIMIT 1", this.pageId)).length > 0;
  }
}

const giftCard = (text: string | null) => { const gift = gifts.giftFrom(text); return gift ? { giftCard: gift.c } : {}; };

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
