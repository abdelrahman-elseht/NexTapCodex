// What goes into the page's order book and what it answers (order-book.ts): an order as it arrives, how it closed, and what the guest's page is
// told. Types only.
import type { StampNote } from "./loyalty-win";
import type { GuestAsk } from "./order-book-ask";
import type * as gifts from "./order-book-gift";
import type { LaterTimes } from "./order-later";
import type { OrderRecord } from "./order-records";
import type { MarkResult } from "./pager-order-guard";
import type { StaffRing } from "./staff-ring";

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
  /** For the order book object alone: the staff's open screens ring for it (domain/staff-ring.ts). */
  ring?: StaffRing | undefined;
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
  /** What became of the order's loyalty gift; `total`, only when it, or a friend's on the same order, was gone by the confirm: what the guest pays, in minor units. */ gift?: gifts.GiftEnd; total?: number;
  /** A gift staff applied to the order after it was sent: the new total (minor units) and the gift's name. */ applied?: gifts.AppliedGift;
  /** A cashier asks to put the card's gift on the order: only the phone that sent it is told, until it answers or `until` passes. */ giftAsk?: GuestAsk };
