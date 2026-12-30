// Owns what staff do with an order they confirmed, from the owner app (owner-pager.ts) and a cashier phone (owner-counter.ts), which check
// who is asking first: start on a booked one and list those, mark it ready, which tells the guest, cancel it, which takes back its stamps (domain/order-staff-cancel.ts), read one order's
// state as its card opens, or
// read which of the recent ones are ready, received by the guest or cancelled by them (inside the late-minutes read, owner-late-orders.ts and -counter).
import type { Context } from "hono";
import type { AppVariables, Env } from "../env";
import { pushGuest, type GuestPushKind } from "../domain/guest-pager";
import type { StampActor } from "../domain/loyalty";
import { settleConfirmed, settleRefused } from "../domain/loyalty-gift-settle";
import { loyaltyCardSecret } from "../domain/loyalty-keys";
import { orderBook } from "../domain/order-book";
import type { OrderMarks } from "../domain/order-book-made";
import { cancelConfirmedOrder } from "../domain/order-staff-cancel";
import type { MarkResult } from "../domain/pager-order-guard";
import { pagerBackground } from "../domain/pager-push";

type StaffContext = Context<{ Bindings: Env; Variables: AppVariables }>;

const push = (env: Env, json: string | null, kind: GuestPushKind, orderId: string) => env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT
  ? pushGuest(json, kind, orderId, { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT }) : Promise.resolve(false);

/** The read goes back to the oldest order the phone still waits on, with room for its push, and four hours at most. */
const MARKS_SLACK_MS = 10 * 60_000, MARKS_MAX_MS = 4 * 3_600_000;

/** For a late-minutes read that also asks about this phone's open orders (`?age=`: how long ago, in ms, its oldest one came):
 * `orders`, the ids marked ready and not received yet, those the guest has (and how long ago they said so) and those the guest
 * cancelled. Nothing without `age`, so no order book call. */
export async function askedMarks(context: StaffContext, pageId: string): Promise<{ orders?: OrderMarks }> {
  const age = Number(context.req.query("age") ?? 0);
  if (!(age > 0)) return {};
  return { orders: await orderBook(context.env, pageId).marks(Date.now() - Math.min(age + MARKS_SLACK_MS, MARKS_MAX_MS)) };
}

/** 200 { order }: the order's present state (domain/order-book-made.ts StaffView), for a card that was just opened; 404 when this
 * page's book has no such order. Changes nothing. */
export async function checkAnswer(context: StaffContext, pageId: string, orderId: string): Promise<Response> {
  const order = await orderBook(context.env, pageId).staffView(orderId);
  return order ? context.json({ order }) : context.notFound();
}

/** Confirm without a stamp, or an order marked fake: 204, or 200 with `already` (closed before this tap) and `gift` (what became of the loyalty gift it
 * uses, domain/loyalty-gift-settle.ts); 404 for an unknown order. */
export async function markAnswer(context: StaffContext, actor: StampActor, orderId: string, action: "done" | "ignore", mark: MarkResult): Promise<Response> {
  if (!mark.ok) return context.notFound();
  if (action === "ignore") await settleRefused(context.env.DB, orderId, mark.gift);
  const gift = action === "done" ? await settleConfirmed(context.env.DB, orderBook(context.env, actor.pageId), () => loyaltyCardSecret(context.env), actor, orderId, mark, new Date()) : undefined;
  return gift || "already" in mark ? context.json({ ...("already" in mark ? { already: mark.already } : {}), ...(gift ? { gift } : {}) }) : context.body(null, 204);
}

/** 200 { ready, told, open }: `told`, the guest's phone has a notification on its way; `open`, their page was on screen in the last
 * minute, so it rings there. With neither, staff must call the guest: the answer waits for the push service to say which. */
export async function readyAnswer(context: StaffContext, pageId: string, orderId: string): Promise<Response> {
  const result = await orderBook(context.env, pageId).ready(orderId);
  if (!result.ok) return context.json({ error: "order_not_confirmed" }, 409);
  const told = await push(context.env, result.push, "ready", orderId);
  return context.json({ ready: true, told, open: result.open === true, ...(result.already ? { already: true } : {}),
    ...(result.received ? { received: true, receivedAge: result.receivedAge } : {}) });
}

/** 200 { now, orders }: the booked orders, to start on, being made and ready, soonest start first (domain/order-book-later.ts BookedList).
 * Each is as the staff's push gave it: the lines, the name, the number and the address. The app is sent the next day's as it connects
 * (order-book-unrung.ts) and asks here only for the rest, or for one it does not know. */
export async function laterAnswer(context: StaffContext, pageId: string): Promise<Response> {
  context.header("cache-control", "private, no-store");
  return context.json(await orderBook(context.env, pageId).booked(Date.now()));
}

/** "Start making" on a booked order: 200 { started }, `already` when another phone pressed it first. A waiting one is confirmed too, and
 * then its loyalty gift is used, as a Confirm does (`gift`, domain/loyalty-gift-settle.ts). */
export async function startAnswer(context: StaffContext, actor: StampActor, orderId: string, by: string): Promise<Response> {
  const orders = orderBook(context.env, actor.pageId), result = await orders.start(orderId, by);
  if (!result.ok) return context.json({ error: "order_not_booked" }, 409);
  const gift = await settleConfirmed(context.env.DB, orders, () => loyaltyCardSecret(context.env), actor, orderId, { ok: true, ...(result.gift ? { gift: result.gift } : {}) }, new Date());
  return context.json({ started: true, ...(result.already ? { already: true } : {}), ...(gift ? { gift } : {}) });
}

/** 200 { cancelled, stampsRemoved, stampsKept, giftReturned? }; the guest's phone is told after the answer when the order was still being made. */
export async function cancelAnswer(context: StaffContext, business: { businessId: string; pageId: string }, orderId: string, by: string): Promise<Response> {
  const { push: guest, stampsRemoved, stampsKept, giftReturned } = await cancelConfirmedOrder(context.env.DB, orderBook(context.env, business.pageId), business.businessId, orderId, by, new Date(),
    () => loyaltyCardSecret(context.env));
  if (guest) {
    const work = push(context.env, guest, "cancelled", orderId), background = pagerBackground(() => context.executionCtx);
    if (background) background(work); else await work;
  }
  return context.json({ cancelled: true, stampsRemoved, stampsKept, ...(giftReturned ? { giftReturned } : {}) });
}
