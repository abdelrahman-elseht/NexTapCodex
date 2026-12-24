// Owns what staff do with an order they confirmed, from the owner app (owner-pager.ts) and a cashier phone (owner-counter.ts), which check
// who is asking first: mark it ready, which tells the guest, cancel it, which takes back its stamps (domain/order-staff-cancel.ts), or
// read which of the recent ones are ready, received by the guest or cancelled by them (inside the late-minutes read, owner-late-orders.ts and -counter).
import type { Context } from "hono";
import type { AppVariables, Env } from "../env";
import { pushGuest, type GuestPushKind } from "../domain/guest-pager";
import { orderBook } from "../domain/order-book";
import type { OrderMarks } from "../domain/order-book-made";
import { waitingAnswer, type WaitingOrder } from "../domain/order-waiting";
import type { Sections } from "../domain/pager-tables";
import { cancelConfirmedOrder } from "../domain/order-staff-cancel";
import { pagerBackground } from "../domain/pager-push";

type StaffContext = Context<{ Bindings: Env; Variables: AppVariables }>;

const push = (env: Env, json: string | null, kind: GuestPushKind, orderId: string) => env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT
  ? pushGuest(json, kind, orderId, { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT }) : Promise.resolve(false);

/** The read goes back to the oldest order the phone still waits on, with room for its push, and four hours at most. */
const MARKS_SLACK_MS = 10 * 60_000, MARKS_MAX_MS = 4 * 3_600_000;

/** The most ids of whole copies a phone names. */
const HAVE_MAX = 50;

/** For a late-minutes read that also asks about this phone's open orders (`?age=`: how long ago, in ms, its oldest one came):
 * `orders`, the ids marked ready and not received yet, those the guest has and those the guest cancelled. With `?have=` (the ids
 * this phone has a whole copy of, empty for none) also `orders.waiting`: the orders nobody answered that this phone lacks, for
 * the tables `sections` allows it (domain/order-waiting.ts). Nothing without either, so no order book call. */
export async function askedMarks(context: StaffContext, pageId: string, sections: () => Promise<Sections | null>): Promise<{ orders?: OrderMarks & { waiting?: WaitingOrder[] } }> {
  const age = Number(context.req.query("age") ?? 0), have = context.req.query("have");
  // an app from before sends no `have` and gets no waiting list
  const seen = have === undefined ? null : await sections();
  if (!(age > 0) && !seen) return {};
  const since = age > 0 ? Date.now() - Math.min(age + MARKS_SLACK_MS, MARKS_MAX_MS) : Date.now();
  const { waiting, ...marks } = await orderBook(context.env, pageId).marks(since, seen ? { ...seen, have: have!.split(",", HAVE_MAX) } : undefined);
  // no `waiting` from an order book object of the release before: the app behaves as before
  return { orders: { ...marks, ...(waiting ? { waiting: await waitingAnswer(context.env, pageId, waiting) } : {}) } };
}

/** 200 { ready, told, open }: `told`, the guest's phone has a notification on its way; `open`, their page was on screen in the last
 * minute, so it rings there. With neither, staff must call the guest: the answer waits for the push service to say which. */
export async function readyAnswer(context: StaffContext, pageId: string, orderId: string): Promise<Response> {
  const result = await orderBook(context.env, pageId).ready(orderId);
  if (!result.ok) return context.json({ error: "order_not_confirmed" }, 409);
  const told = await push(context.env, result.push, "ready", orderId);
  return context.json({ ready: true, told, open: result.open === true, ...(result.already ? { already: true } : {}), ...(result.received ? { received: true } : {}) });
}

/** 200 { cancelled, stampsRemoved, stampsKept }; the guest's phone is told after the answer when the order was still being made. */
export async function cancelAnswer(context: StaffContext, business: { businessId: string; pageId: string }, orderId: string, by: string): Promise<Response> {
  const { push: guest, ...stamps } = await cancelConfirmedOrder(context.env.DB, orderBook(context.env, business.pageId), business.businessId, orderId, by, new Date());
  if (guest) {
    const work = push(context.env, guest, "cancelled", orderId), background = pagerBackground(() => context.executionCtx);
    if (background) background(work); else await work;
  }
  return context.json({ cancelled: true, ...stamps });
}
