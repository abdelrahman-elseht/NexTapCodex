// Owns what staff do with an order they confirmed, from the owner app (owner-pager.ts) and a cashier phone (owner-counter.ts), which check
// who is asking first: mark it ready, which tells the guest, or cancel it, which takes back its stamps (domain/order-staff-cancel.ts).
import type { Context } from "hono";
import type { AppVariables, Env } from "../env";
import { pushGuest, type GuestPushKind } from "../domain/guest-pager";
import { orderBook } from "../domain/order-book";
import { cancelConfirmedOrder } from "../domain/order-staff-cancel";
import { pagerBackground } from "../domain/pager-push";

type StaffContext = Context<{ Bindings: Env; Variables: AppVariables }>;

const push = (env: Env, json: string | null, kind: GuestPushKind, orderId: string) => env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT
  ? pushGuest(json, kind, orderId, { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT }) : Promise.resolve(false);

/** 200 { ready, told, open }: `told`, the guest's phone has a notification on its way; `open`, their page was on screen in the last
 * minute, so it rings there. With neither, staff must call the guest: the answer waits for the push service to say which. */
export async function readyAnswer(context: StaffContext, pageId: string, orderId: string): Promise<Response> {
  const result = await orderBook(context.env, pageId).ready(orderId);
  if (!result.ok) return context.json({ error: "order_not_confirmed" }, 409);
  const told = await push(context.env, result.push, "ready", orderId);
  return context.json({ ready: true, told, open: result.open === true, ...(result.already ? { already: true } : {}) });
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
