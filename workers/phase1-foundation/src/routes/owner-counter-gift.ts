// Owns the cashier's calls for a customer's gift on an order: what it would take off, putting it on (domain/loyalty-gift-counter.ts,
// which has every rule), and asking the customer to approve it (domain/loyalty-gift-ask.ts). All need a signed-in cashier on a counter
// phone of the order's page and the loyalty plan, as the other card routes do (owner-counter.ts requireCounter). The request never
// names a card or a number; putting it on takes a signed-in manager or the code of the customer's phone.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { signedManager } from "../domain/counter";
import { askGift, takeBackAsk } from "../domain/loyalty-gift-ask";
import { applyCounterGift, previewCounterGift, type CounterPlace } from "../domain/loyalty-gift-counter";
import { loyaltyCardSecret } from "../domain/loyalty-keys";
import { orderBook } from "../domain/order-book";
import { requireCounter } from "./owner-counter";
import { input, type OwnerContext } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const gift = "/owner/businesses/:businessId/pages/:pageId/counter/orders/:orderId{[0-9a-f-]{36}}/gift";
const router = new Hono<App>();
const total = z.number().int().min(0).max(1e9);

function placeOf(context: OwnerContext): CounterPlace {
  const lock = context.get("counterLock")!;
  return { db: context.env.DB, orders: orderBook(context.env, lock.pageId), books: (pageId) => orderBook(context.env, pageId), secret: () => loyaltyCardSecret(context.env),
    actor: { businessId: lock.businessId, pageId: lock.pageId, cashierId: lock.cashierId!, cashierName: lock.cashierName! }, now: new Date() };
}

// 200 { usable, reason?, gift?, totalMinor?, withGiftMinor?, offMinor?, currency?, stamped? }
router.post(gift + "/preview", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  await input(context, z.object({}).strict());
  return context.json(await previewCounterGift(placeOf(context), context.req.param("orderId") ?? ""));
});

// 200 { applied, state, already?, gift, totalMinor, beforeMinor, offMinor, currency, itemsOffMinor? }; a refusal is { error, ...the fresh preview }.
// A cashier sends the customer's scanned `code`; without one they are told customer_needed and may ask (below).
router.post(gift, async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, z.object({ expectTotalMinor: total, code: z.string().min(1).max(64).optional() }).strict());
  const result = await applyCounterGift(placeOf(context), context.req.param("orderId") ?? "", body.expectTotalMinor,
    { manager: signedManager(context.get("counterLock")!), code: body.code });
  if (result.ok) return context.json({ applied: true, state: result.state, ...(result.already ? { already: true } : {}), gift: result.gift,
    totalMinor: result.totalMinor, beforeMinor: result.beforeMinor, offMinor: result.offMinor, currency: result.currency,
    ...(result.itemsOffMinor ? { itemsOffMinor: result.itemsOffMinor } : {}) });
  const status = result.error === "order_not_found" || result.error === "card_code_invalid" ? 404 : result.error === "customer_needed" ? 403 : result.error === "gift_failed" ? 503 : 409;
  return context.json({ ...result.preview, error: result.error }, status);
});

// { expectTotalMinor }: asks the customer; 200 { gift?, giftAsk }. { cancel: true }: takes the request back; 200 { cancelled, gift?, giftAsk? }.
router.post(gift + "/ask", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, z.union([z.object({ expectTotalMinor: total }).strict(), z.object({ cancel: z.literal(true) }).strict()]));
  const place = placeOf(context), orderId = context.req.param("orderId") ?? "";
  if ("cancel" in body) {
    const cancelled = await takeBackAsk(place, orderId);
    return context.json({ cancelled, ...await place.orders.staffGift(orderId) });
  }
  const result = await askGift(place, orderId, body.expectTotalMinor);
  if (!result.ok) return context.json({ ...result.preview, error: result.error }, result.error === "order_not_found" ? 404 : 409);
  return context.json(result.asked);
});

export default router;
