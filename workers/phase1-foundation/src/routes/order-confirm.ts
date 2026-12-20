// Owns what a staff confirm adds to an order with a guest's number: the loyalty stamp given in the same request (owner,
// Dec 20: no separate Stamp tap), and the staff cancel of a confirmed order with its stamps (domain/order-staff-cancel.ts).
// Shared by the owner app routes (owner-pager.ts) and the cashier phone routes (owner-counter.ts). The stamp rules stay in
// domain/loyalty-guest.ts stampOrder; this file only decides when to try and how a refusal reads. Also staff's "Ready"
// and "Ready now" on an order (owner, Dec 20: the guest's pager), with the guest's push (domain/guest-pager.ts).
import type { Context } from "hono";
import type { AppVariables, Env } from "../env";
import { DomainError } from "../domain/errors";
import { tierHasFeature } from "../domain/entitlements";
import type { StampActor } from "../domain/loyalty";
import { loyaltyCardSecret } from "../domain/loyalty-keys";
import { stampOrder } from "../domain/loyalty-guest";
import type { OrderBookApi } from "../domain/order-book";
import type { MarkResult } from "../domain/pager-order-guard";
import { orderStampAnswer } from "./owner-loyalty";
import { sendGuestReady } from "../domain/guest-pager";
import { pagerBackground } from "../domain/pager-push";

type App = { Bindings: Env; Variables: AppVariables };

/** The stamp's retry key for a confirm: one per order, so a confirm sent twice still gives one stamp. */
export const confirmStampKey = (orderId: string) => `o-${orderId}`;

/** Why the confirm gave no stamp, for a short line on the order card. minimum_confirm_required leaves the staff tick
 *  (the bill reached the minimum) on the card; any other code is shown as is. */
export type NoStamp = { error: string; nextStampAt?: string | null; cap?: number };
export type ConfirmStamp = { stamp: Awaited<ReturnType<typeof orderStampAnswer>> } | { noStamp: NoStamp };

/**
 * After a fresh confirm: stamps the order's guest when the order holds a number not yet stamped, has no group guests (staff
 * count those at the table, so it stays a manual stamp), and the business's tier has loyalty. `actor` is null when no
 * cashier is signed in on a cashier phone (a stamp needs one): the card keeps its Stamp button then. The confirm itself has
 * already happened, so a stamp the rules refuse (gap between stamps, under the minimum, the cashier's cap, loyalty off)
 * answers noStamp with its code instead of failing the request.
 */
export async function stampWithConfirm(context: Context<App>, orders: OrderBookApi, orderId: string, mark: MarkResult, planTier: string | null,
  actor: StampActor | null): Promise<ConfirmStamp | null> {
  if (!mark.ok || "already" in mark || !mark.claim || mark.claim.group || !actor || !tierHasFeature(planTier, "loyalty")) return null;
  try {
    const result = await stampOrder(context.env.DB, orders, loyaltyCardSecret(context.env), actor, orderId, confirmStampKey(orderId), new Date());
    return { stamp: await orderStampAnswer(context, result) };
  } catch (error) {
    if (!(error instanceof DomainError)) {
      console.error("confirm_stamp_failed", error instanceof Error ? error.message : String(error));
      return { noStamp: { error: "stamp_failed" } };
    }
    const card = error.details?.card as { nextStampAt?: string | null } | undefined;
    const cap = error.details?.cap;
    return { noStamp: { error: error.code, ...(card ? { nextStampAt: card.nextStampAt ?? null } : {}), ...(typeof cap === "number" ? { cap } : {}) } };
  }
}

/** Staff's answers on an order card: confirm, ignore, Ready (a confirmed order) and Ready now (confirm and Ready at once). */
export const orderActions = ["done", "ignore", "ready", "done_ready"] as const;
export type OrderAction = typeof orderActions[number];

/** Tells the guest's phone that its order is ready (the subscription the order kept), after the response. Nothing without
 * a subscription or the Worker's push keys. */
export function notifyGuestReady(context: Context<App>, push: string | null | undefined, orderId: string): void {
  const env = context.env;
  if (!push || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return;
  const work = sendGuestReady(push, orderId, null, { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT })
    .catch(() => false);
  const background = pagerBackground(() => context.executionCtx);
  if (background) background(work);
}

/**
 * One staff answer on an order (the owner app and the cashier phone share it). Confirm and Ready now also give the loyalty
 * stamp (stampWithConfirm); Ready and Ready now notify the guest's phone. Answers the route's reply: 404 for an order that is
 * not there (or not confirmed, for Ready), 200 { already } when another phone closed it first, 200 { ready } for Ready,
 * 200 { stamp } or { noStamp } after a stamp try, else 204.
 */
export async function answerOrder(context: Context<App>, orders: OrderBookApi, orderId: string, action: OrderAction, by: string, planTier: string | null,
  actor: StampActor | null): Promise<Response> {
  if (action === "ready") {
    const ready = await orders.ready(orderId);
    if (!ready.ok) return context.notFound();
    if (!("already" in ready)) notifyGuestReady(context, ready.push, orderId);
    return context.json({ ready: ready.readyAt, ...("already" in ready ? { already: true } : {}) });
  }
  const readyToo = action === "done_ready";
  const result = await orders.mark(orderId, action === "done_ready" ? "done" : action, by, Date.now(), readyToo);
  if (!result.ok) return context.notFound();
  if ("already" in result) return context.json({ already: result.already });
  if (readyToo) notifyGuestReady(context, result.push, orderId);
  const stamp = await stampWithConfirm(context, orders, orderId, result, planTier, actor);
  if (readyToo) return context.json({ ...(stamp ?? {}), ready: true });
  return stamp ? context.json(stamp) : context.body(null, 204);
}
