// Owns the cashier's two calls for a customer's gift on an order: what it would take off, and putting it on (domain/loyalty-gift-counter.ts,
// which has every rule). Both need a signed-in cashier on a counter phone of the order's page and the loyalty plan, as the other card routes
// do (owner-counter.ts requireCounter). The request never names a card or a number.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { applyCounterGift, previewCounterGift, type CounterPlace } from "../domain/loyalty-gift-counter";
import { loyaltyCardSecret } from "../domain/loyalty-keys";
import { orderBook } from "../domain/order-book";
import { requireCounter } from "./owner-counter";
import { input, type OwnerContext } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const gift = "/owner/businesses/:businessId/pages/:pageId/counter/orders/:orderId{[0-9a-f-]{36}}/gift";
const router = new Hono<App>();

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

// 200 { applied, state, already?, gift, totalMinor, beforeMinor, offMinor, currency }; a refusal is { error, ...the fresh preview }.
router.post(gift, async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, z.object({ expectTotalMinor: z.number().int().min(0).max(1e9) }).strict());
  const result = await applyCounterGift(placeOf(context), context.req.param("orderId") ?? "", body.expectTotalMinor);
  if (result.ok) return context.json({ applied: true, state: result.state, ...(result.already ? { already: true } : {}), gift: result.gift,
    totalMinor: result.totalMinor, beforeMinor: result.beforeMinor, offMinor: result.offMinor, currency: result.currency });
  const status = result.error === "order_not_found" ? 404 : result.error === "gift_failed" ? 503 : 409;
  return context.json({ ...result.preview, error: result.error }, status);
});

export default router;
