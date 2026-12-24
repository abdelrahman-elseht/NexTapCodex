// Owns one page's guest orders as staff and the guest see them: the order limits and spam flags, the order's loyalty
// claim (the order's phone, for the one-tap stamp) and its group guests' claims, confirm and fake marks, the guest's
// status and cancel, and the page's nightly order totals. Phase 3 cost plan: the rows live in a Durable Object per page
// (order-book-object.ts, owned by the staff Worker), so an order writes no D1 row; the claim rides on the order's own row.
// The same class runs on D1 when the Worker has no ORDER_BOOK binding (the tests), where one table holds every page.
// Stores no readable order content: no item, name or number, only keys (domain/pager-order-guard.ts), the claim's keyed phone
// hash and, while nobody has answered the order, the whole order encrypted (domain/order-content.ts, order-book-waiting.ts).
// Every write that answers an order empties it. Rules and their windows stay in domain/pager-order-guard.ts; the stamp itself in loyalty-order-stamp.ts.
import type { D1Database, DurableObjectNamespace } from "@cloudflare/workers-types";
import { d1OrderSql, migrateOrderBook, type OrderSql } from "./order-book-schema";
import { orderLimitsOrDefault } from "./order-limits";
import type { StampNote } from "./loyalty-win";
import * as made from "./order-book-made";
import * as sends from "./order-book-send";
import * as waiting from "./order-book-waiting";
import { KeptContents } from "./order-content";
import { dayIn, hourIn } from "./order-book-time";
import { writeRow } from "./order-book-row";
import {
  addressFlagWindowMs, flagAfterBlocked, flagAfterCancelled, flagAfterIgnored, flagWindowMs, guestCancelWindowMs, repeatWindowMs,
  tableKey, waitingWindowMs, type GuardResult, type MarkResult,
} from "./pager-order-guard";

export { d1OrderSql, migrateOrderBook, ORDER_BOOK_SCHEMA_VERSION, type OrderSql } from "./order-book-schema";
export { dayIn, hourIn, nextNightlyRun } from "./order-book-time";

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
  /** The whole order as its push carries it, uncut: the book seals it for the order's own row (domain/order-content.ts). */
  push?: Uint8Array | null;
};
/** An order as a later try writes it again, when the first try's failure removed it while the later one was ringing. */
export type TakenOrder = Omit<GuardInput, "orderId" | "limits" | "newDevice" | "newId" | "now"> & { orderId: string; scanned?: 1 };
/** What the guest's page is told: an order staff ignored reads 'ignored' (owner, 2026-12-14: the guest sees it and may call). */
export type GuestOrderState = "waiting" | "confirmed" | "cancelled" | "ignored";
export type CancelResult = { cancelled: { table: string } } | { state: GuestOrderState | null };
/** totalMinor: the order's stampTotalMinor (null when the order had no server price, or was stored before Dec 19). */
export type TakeClaimResult = { claim: OrderClaim; totalMinor: number | null } | { refused: "already_stamped" | "order_cancelled" | "order_not_found" };
/** Staff's Confirm that also stamps: how the order closed, and its claim taken for the stamp (or why there is none). */
export type ConfirmResult = { mark: MarkResult; taken: TakeClaimResult | { refused: "no_number" } | null };
/** The guest page's status answer: `soon` while the stamp of a just confirmed order is still being written. A confirmed order adds how
 * long ago it was confirmed (`made`, ms, so the phone's clock does not matter), its countdown (`in`, minutes) and, once staff marked
 * it, how long ago it was ready (`ready`, ms). `by: "staff"`: staff cancelled it after confirming. `held`: its stamp still stands though
 * there is no count to show; an order that had one and has neither lost it (Undo, a staff cancel). */
export type GuestOrderView = { state: GuestOrderState; soon?: true; note?: StampNote; made?: number; in?: number; ready?: number; by?: "staff"; held?: true };
export type DayTotals = { day: string; orders: number; confirmed: number; cancelled: number; ignored: number; blocked: number; dineIn: number;
  delivery: number; pickup: number; stamped: number; byHour: number[]; medianConfirmSeconds: number | null };

/** What every caller of one page's orders uses: the object's RPC stub and the class below have the same methods. */
export interface OrderBookApi {
  guard(input: GuardInput): Promise<GuardResult>;
  takeScanned(input: { table: string; device: string; orderId: string; now?: number; claim?: OrderClaim | null; timeZone?: string | null; stampTotalMinor?: number | null;
    readyInMinutes?: number | null; push?: Uint8Array | null }): Promise<"taken" | "already" | "cancelled" | { again: number }>;
  release(orderId: string, first?: boolean): Promise<boolean>;
  delivered(order: TakenOrder): Promise<void>;
  known(orderId: string, by: { device: string } | { address: string }): Promise<sends.Known>;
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
  ready(orderId: string, now?: number): Promise<made.ReadyResult>;
  received(orderId: string, device: string, now?: number): Promise<made.ReceivedAnswer>;
  /** With `ask`, also the orders still waiting (domain/order-book-waiting.ts); an object of the release before ignores it. */
  marks(sinceMs: number, ask?: waiting.Ask): Promise<waiting.MarksAndWaiting>;
  savePush(orderId: string, device: string, push: string): Promise<boolean>;
  staffCancel(orderId: string, by: string, sinceMs: number, now?: number): Promise<made.StaffCancelResult>;
  stampRemoved(orderId: string): Promise<void>;
}

type Row = { id: string; table_key: string; device_key: string; state: string; created_at: number; repeat_key: string | null; ip_key: string | null; guest_cancelled: number };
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

  private readonly kept: KeptContents;

  /** `secret`: the Worker secret in the key of the kept contents; without it none are kept. */
  constructor(private readonly sql: OrderSql, readonly pageId: string, secret?: string) {
    this.kept = new KeptContents(sql, pageId, secret);
  }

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
    address?: string | null; groupMembers?: string | null; claim?: OrderClaim | null; stampTotalMinor?: number | null; readyInMinutes?: number | null; scanned?: 1; contents?: string | null }): Promise<void> {
    const claim = values.claim ?? null;
    const total = Number.isSafeInteger(values.stampTotalMinor) && values.stampTotalMinor! >= 0 ? values.stampTotalMinor! : null;
    await writeRow(this.sql, { k: await this.nextKey(now), id: values.id, page_id: this.pageId, table_key: values.table, device_key: values.device, state: values.state, created_at: now,
      repeat_key: values.repeatKey ?? null, ip_key: values.address ?? null, group_members: values.groupMembers ?? null, claim_key: claim?.key ?? null, claim_last3: claim?.last3 ?? null,
      claim_first_name: claim?.firstName ?? null, stamp_total_minor: total, ready_in_minutes: made.readyMinutesOrNull(values.readyInMinutes), scanned: values.scanned ?? null, contents: values.contents ?? null },
    async (createdAt) => dayIn(createdAt, await this.timeZone()) <= await this.checkpoint());
  }

  /** The order limits and flags (domain/pager-order-guard.ts): one read of the page's last day, then the order or, at most
   * once a minute per phone, one 'blocked' row. The first copy of an order id wins; a second answers 'known', with `ring`
   * when it is the sender's own order, still waiting, so it rings again (domain/order-book-send.ts). */
  async guard(input: GuardInput): Promise<GuardResult> {
    const now = input.now ?? Date.now();
    const newId = input.newId ?? (() => crypto.randomUUID());
    const orderId = input.orderId ?? newId();
    const address = input.address ?? null;
    // sealed first: nothing but storage runs between the checks below and the write
    const contents = await this.kept.seal(orderId, input.push, now);
    const there = (await this.sql.all("SELECT 1 AS x FROM order_book WHERE id=?", orderId)).length > 0;
    const again = there ? await sends.ringAgain(this.sql, this.pageId, orderId, input.newDevice && address ? { address } : { device: input.device }, { ...input, contents, now }) : null;
    if (there && !again) return { ok: false, reason: "known" };
    const table = tableKey(input.table);
    const { tableWaitingMax, phoneGapMinutes } = orderLimitsOrDefault(input.limits);
    const deviceGapMs = phoneGapMinutes * 60_000;
    const byAddress = input.newDevice ? address : null;
    const deviceSince = now - deviceGapMs, waitingSince = now - waitingWindowMs, repeatSince = now - repeatWindowMs, addressSince = now - addressFlagWindowMs;
    const rows = await this.sql.all<Row>(`SELECT id,table_key,device_key,state,created_at,repeat_key,ip_key,guest_cancelled FROM order_book
      WHERE page_id=? AND created_at>?`, this.pageId, now - flagWindowMs);
    let lastDevice: number | null = null, oldestWaiting: number | null = null, lastBlocked: number | null = null;
    let tableWaiting = 0, ignored = 0, blocked = 0, repeats = 0, addressIgnored = 0, addressBlocked = 0, cancelled = 0, addressCancelled = 0;
    for (const row of rows) {
      if (row.id === orderId) continue;   // an order ringing again is not its own repeat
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
    const flagged = ignored >= flagAfterIgnored || blocked >= flagAfterBlocked || addressIgnored >= flagAfterIgnored || addressBlocked >= flagAfterBlocked
      || cancelled >= flagAfterCancelled || addressCancelled >= flagAfterCancelled;
    if (again) return { ok: false, reason: "known", ring: { at: again.at, flagged, repeat: repeats > 0 } };
    if (lastDevice === null && tableWaiting < tableWaitingMax) {
      await this.insert(now, { id: orderId, table, device: input.device, state: "waiting", repeatKey: input.repeatKey ?? null, address,
        groupMembers: input.groupMembers ?? null, claim: input.claim ?? null, stampTotalMinor: input.stampTotalMinor ?? null,
        readyInMinutes: input.readyInMinutes ?? null, contents: waiting.storedContents(contents, flagged, repeats > 0) });
      await this.keepZone(input.timeZone);
      return { ok: true, orderId, flagged, repeat: repeats > 0 };
    }
    // Only when the order was refused, and at most once a minute per phone, so a script hammering the page writes little.
    if (lastBlocked === null) await this.insert(now, { id: newId(), table, device: input.device, state: "blocked", address });
    if (lastDevice !== null) return { ok: false, reason: "device", retryAfterSeconds: Math.max(1, Math.ceil((lastDevice + deviceGapMs - now) / 1000)) };
    return { ok: false, reason: "table", retryAfterSeconds: Math.max(1, Math.ceil(((oldestWaiting ?? now) + waitingWindowMs - now) / 1000)) };
  }

  /** A guest's order brought in by a waiter's scan: no limits, the first copy of an id wins ('already', 'cancelled' when
   * the guest cancelled it, or `again` with the order's time when it still waits and so rings once more). The claim, when the order carries a number, goes on the same row. */
  async takeScanned(input: { table: string; device: string; orderId: string; now?: number; claim?: OrderClaim | null; timeZone?: string | null; stampTotalMinor?: number | null;
    readyInMinutes?: number | null; push?: Uint8Array | null }): Promise<"taken" | "already" | "cancelled" | { again: number }> {
    const now = input.now ?? Date.now();
    const contents = await this.kept.seal(input.orderId, input.push, now);
    const found = await this.sql.all<{ cancelled: number }>("SELECT guest_cancelled AS cancelled FROM order_book WHERE id=?", input.orderId);
    if (found.length) {
      if (Number(found[0]!.cancelled) === 1) return "cancelled";
      const again = await sends.ringAgain(this.sql, this.pageId, input.orderId, "staff", { ...input, contents, now });
      return again ? { again: again.at } : "already";
    }
    await this.insert(now, { id: input.orderId, table: tableKey(input.table), device: input.device, state: "waiting", claim: input.claim ?? null,
      stampTotalMinor: input.stampTotalMinor ?? null, readyInMinutes: input.readyInMinutes ?? null, scanned: 1,
      contents: waiting.storedContents(contents) });
    await this.keepZone(input.timeZone);
    return "taken";
  }

  /** A try's ring reached no phone (domain/order-book-send.ts missed): true when a phone has the order all the same. */
  release(orderId: string, first = true) { return sends.missed(this.sql, this.pageId, orderId, first); }

  /** A later try's ring was accepted: the order stays, written again if the first try's failure removed it meanwhile. */
  async delivered(order: TakenOrder, now = Date.now()): Promise<void> {
    const contents = await this.kept.seal(order.orderId, order.push, now);
    if (await sends.taken(this.sql, this.pageId, order.orderId, now)) return;
    await this.insert(now, { id: order.orderId, table: tableKey(order.table), device: order.device, state: "waiting", repeatKey: order.repeatKey ?? null, address: order.address ?? null,
      groupMembers: order.groupMembers ?? null, claim: order.claim ?? null, stampTotalMinor: order.stampTotalMinor ?? null, readyInMinutes: order.readyInMinutes ?? null,
      contents: waiting.storedContents(contents), ...(order.scanned ? { scanned: order.scanned } : {}) });
    await this.keepZone(order.timeZone);
    await sends.taken(this.sql, this.pageId, order.orderId, now);
  }

  /** What an order id sent again is to its sender (domain/order-book-send.ts). */
  known(orderId: string, by: { device: string } | { address: string }) { return sends.known(this.sql, this.pageId, orderId, by); }

  /** Confirm ('done', the first wins) or mark fake ('ignore'), as domain/pager-order-guard.ts describes. Neither changes a
   * confirmed order: both answer how it was closed. */
  async mark(orderId: string, action: "done" | "ignore", by = "", now = Date.now()): Promise<MarkResult> {
    const changed = action === "ignore"
      ? await this.sql.run("UPDATE order_book SET state='ignored',contents=NULL WHERE id=? AND page_id=? AND state IN ('waiting','ignored')", orderId, this.pageId)
      : await this.sql.run("UPDATE order_book SET state='done',closed_by=?,closed_at=?,contents=NULL WHERE id=? AND page_id=? AND state IN ('waiting','ignored')",
        by.slice(0, 40), now, orderId, this.pageId);
    if (changed > 0) return { ok: true };
    const row = (await this.sql.all<{ state: string; closed_by: string | null; guest_cancelled: number; staff: number | null }>(
      "SELECT state,closed_by,guest_cancelled,staff_cancelled_at AS staff FROM order_book WHERE id=? AND page_id=?", orderId, this.pageId))[0];
    if (row?.state !== "done") return { ok: false };
    return { ok: true, already: { by: row.closed_by ?? "", guestCancelled: Number(row.guest_cancelled) === 1, ...(row.staff ? { staffCancelled: true } : {}) } };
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
      staff: number | null; ready: number | null; minutes: number | null }>(`SELECT state,guest_cancelled,device_key,closed_at,claim_stamped_at AS stamped,stamp_note AS note,
      staff_cancelled_at AS staff,ready_at AS ready,ready_in_minutes AS minutes FROM order_book WHERE id=? AND page_id=?`, orderId, this.pageId))[0];
    if (!row || row.state === "blocked") return null;
    if (row.state === "ignored") return { state: "ignored" };
    if (row.state !== "done") return { state: "waiting" };
    if (Number(row.guest_cancelled) === 1) return { state: "cancelled" };
    if (row.staff) return { state: "cancelled", by: "staff", ...(row.stamped ? { held: true as const } : {}) };
    const closedAt = Number(row.closed_at ?? now);
    const view: GuestOrderView = { state: "confirmed", made: Math.max(0, now - closedAt), ...(row.minutes ? { in: Number(row.minutes) } : {}),
      ...(row.ready ? { ready: Math.max(0, now - Number(row.ready)) } : {}) };
    if (!row.stamped) return view;
    if (!row.note) return { ...view, ...(now - closedAt < stampingMs ? { soon: true as const } : { held: true as const }) };
    const { c, ...note } = JSON.parse(row.note) as StampNote;
    return { ...view, note: { ...note, ...(c && device === row.device_key ? { c } : {}) } };
  }

  /** The guest cancelled a waiting order within guestCancelWindowMs: it closes as cancelled, and in the same write its
   * claims not yet stamped go (its own and its group guests'), so no stamp tap can stamp it. Otherwise the order's state. */
  async cancel(orderId: string, now = Date.now()): Promise<CancelResult> {
    const rows = await this.sql.all<{ table_key: string }>(`UPDATE order_book SET state='done',guest_cancelled=1,closed_by=NULL,closed_at=?,group_members=NULL,contents=NULL,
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

  /** Takes the order's claim for a stamp (one write, so two taps at once give one stamp), or says why not. */
  async takeClaim(orderId: string, sinceMs: number, at: string): Promise<TakeClaimResult> {
    const taken = await this.sql.all<{ claim_key: string; claim_last3: string; claim_first_name: string | null; total: number | null }>(`UPDATE order_book SET claim_stamped_at=?
      WHERE id=? AND page_id=? AND claim_key IS NOT NULL AND claim_stamped_at IS NULL AND staff_cancelled_at IS NULL AND created_at>=? RETURNING claim_key,claim_last3,claim_first_name,stamp_total_minor AS total`,
    at, orderId, this.pageId, sinceMs);
    if (taken[0]) return { claim: { key: taken[0].claim_key, last3: taken[0].claim_last3, firstName: taken[0].claim_first_name },
      totalMinor: taken[0].total === null || taken[0].total === undefined ? null : Number(taken[0].total) };
    const row = (await this.sql.all<{ stamped: string | null; cancelled: number; created_at: number }>(
      "SELECT claim_stamped_at AS stamped,(guest_cancelled=1 OR staff_cancelled_at IS NOT NULL) AS cancelled,created_at FROM order_book WHERE id=? AND page_id=?", orderId, this.pageId))[0];
    if (row?.stamped && Number(row.created_at) >= sinceMs) return { refused: "already_stamped" };
    return { refused: Number(row?.cancelled) === 1 ? "order_cancelled" : "order_not_found" };
  }

  /** Confirm with the stamp asked: mark("done") and takeClaim in one write. An order already confirmed (another phone, or a
   * retry whose answer was lost) can still take its claim: one order, one stamp, whoever's tap arrives. */
  async confirm(orderId: string, by: string, sinceMs: number, at: string, now = Date.now()): Promise<ConfirmResult> {
    const row = (await this.sql.all<{ claim_key: string | null; claim_last3: string; claim_first_name: string | null; total: number | null; stamped: string | null }>(
      `UPDATE order_book SET state='done',closed_by=?,closed_at=?,contents=NULL,
        claim_stamped_at=CASE WHEN claim_key IS NOT NULL AND claim_stamped_at IS NULL AND created_at>=? THEN ? ELSE claim_stamped_at END
      WHERE id=? AND page_id=? AND state IN ('waiting','ignored') RETURNING claim_key,claim_last3,claim_first_name,stamp_total_minor AS total,claim_stamped_at AS stamped`,
      by.slice(0, 40), now, sinceMs, at, orderId, this.pageId))[0];
    if (row) {
      return { mark: { ok: true }, taken: !row.claim_key ? { refused: "no_number" } : row.stamped !== at ? { refused: row.stamped ? "already_stamped" : "order_not_found" }
        : { claim: { key: row.claim_key, last3: row.claim_last3, firstName: row.claim_first_name }, totalMinor: row.total === null || row.total === undefined ? null : Number(row.total) } };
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
   * not approved gone, in the same write. An order Confirm closed keeps them for closeGroup. */
  async finishStamp(orderId: string, by: string, now = Date.now(), note: StampNote | null = null): Promise<void> {
    await this.sql.run(`UPDATE order_book SET state='done',closed_by=CASE WHEN state='waiting' THEN ? ELSE closed_by END,
      closed_at=CASE WHEN state='waiting' THEN ? ELSE closed_at END,group_members=CASE WHEN state='waiting' THEN NULL ELSE group_members END,stamp_note=?,contents=NULL
      WHERE id=? AND page_id=? AND state IN ('waiting','done') AND staff_cancelled_at IS NULL`, by.slice(0, 40), now, note ? JSON.stringify(note) : null, orderId, this.pageId);
  }

  /** The order's stamp was undone: its number and note go, so no tap stamps that card again and staff can type another number
   * (claimByPhone). The order stays confirmed. */
  async dropClaim(orderId: string, key: string): Promise<void> {
    await this.sql.run(`UPDATE order_book SET claim_key=NULL,claim_last3=NULL,claim_first_name=NULL,claim_stamped_at=NULL,stamp_note=NULL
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

  /** The group guests counted after Confirm stamped the order: the first `limit`; the rest go for good, so a retry takes no one else. */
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

  // after the confirm: domain/order-book-made.ts
  ready(orderId: string, now = Date.now()) { return made.ready(this.sql, this.pageId, orderId, now); }
  received(orderId: string, device: string, now = Date.now()) { return made.received(this.sql, this.pageId, orderId, device, now); }
  marks(sinceMs: number, ask?: waiting.Ask, now = Date.now()): Promise<waiting.MarksAndWaiting> {
    return ask ? waiting.marksAndWaiting(this.sql, this.pageId, sinceMs, ask, now, (id, sealed) => this.kept.open(id, sealed)) : made.marks(this.sql, this.pageId, sinceMs);
  }
  savePush(orderId: string, device: string, push: string) { return made.savePush(this.sql, this.pageId, orderId, device, push); }
  staffCancel(orderId: string, by: string, sinceMs: number, now = Date.now()) { return made.staffCancel(this.sql, this.pageId, orderId, by, sinceMs, now); }
  stampRemoved(orderId: string) { return made.stampRemoved(this.sql, this.pageId, orderId); }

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
   * The nightly totals: every whole local day (the page's time zone) after the saved checkpoint that has rows, written to
   * D1's page_order_days (one row per page a day), then the checkpoint. A day is counted again from its rows on a second
   * run, never added to, so running twice counts nothing twice. Stamps count on the order's day as they stand at the run.
   * Returns the days written.
   */
  async nightly(db: D1Database, now = Date.now()): Promise<DayTotals[]> {
    const zone = await this.timeZone();
    const today = dayIn(now, zone);
    const checkpoint = await this.checkpoint();
    await this.kept.dropOldKeys(now);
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
      await this.sql.run("INSERT INTO order_book_meta (name,value) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value", `rolled_up:${this.pageId}`, yesterday);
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

const migrated = new WeakSet<D1Database>();
type OrderBookEnv = { DB: D1Database; ORDER_BOOK?: DurableObjectNamespace | undefined; VAPID_PRIVATE_KEY?: string | undefined };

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
  const book = new OrderBook(sql, pageId, env.VAPID_PRIVATE_KEY);
  const ready = migrated.has(env.DB) ? Promise.resolve() : migrateOrderBook(sql).then(() => { migrated.add(env.DB); });
  return new Proxy(book, {
    get: (target, name: string) => {
      const method = target[name as keyof OrderBook];
      return typeof method === "function" ? async (...args: unknown[]) => { await ready; return (method as (...all: unknown[]) => unknown).apply(target, args); } : method;
    },
  });
}
