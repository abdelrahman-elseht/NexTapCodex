// Owns the owner's late-order setting routes (minutes before an unanswered order shows "Late" on the cashier screen):
// read and save for a branch's owner app (the read also carries which orders are ready or received, order-made.ts), with the guest's countdown settings (ready-buffer: the extra minutes, and the time for an order with no item time). The cashier phone reads the same value from routes/owner-counter.ts. Rule and
// limits: domain/late-order.ts. Mounted in routes/domain.ts; it also mounts the owner's order limits
// (routes/owner-order-limits.ts), which share the per-business table business_counter_settings, and "Stop orders"
// (routes/owner-order-stops.ts).
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { getCountdown, getLateMinutes, setDefaultReadyMinutes, setLateMinutes, setReadyBuffer } from "../domain/late-order-settings";
import { DEFAULT_READY_MAX, DEFAULT_READY_OFF, LATE_MINUTES_MAX, LATE_MINUTES_MIN, READY_BUFFER_MAX, READY_BUFFER_MIN } from "../domain/late-order";
import { authorizeBranch } from "./owner-pager";
import { tierHasFeature } from "../domain/entitlements";
import { askedMarks } from "./order-made";
import { phoneSections } from "../domain/order-waiting";
import { authorizeOwnerRoute, input } from "./owner-route-helpers";
import orderLimitsRouter from "./owner-order-limits";
import orderStopsRouter from "./owner-order-stops";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const lateOrders = "/owner/businesses/:businessId/pages/:pageId/late-orders";

// `badge` is false below tier 4: the Late badge is a staff extra, so the owner app shows no Late on its order cards there.
router.get(lateOrders, async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  const business = await context.env.DB.prepare("SELECT plan_tier AS planTier FROM businesses WHERE id=?")
    .bind(context.req.param("businessId") ?? "").first<{ planTier: string | null }>();
  if (!business) return context.notFound();
  context.header("cache-control", "private, no-store");
  // the page is this business's: authorizeOwnerRoute checked it above. `device`: this phone's pager subscription, for its section
  const pageId = context.req.param("pageId") ?? "";
  return context.json({ minutes: await getLateMinutes(context.env.DB, context.req.param("businessId") ?? ""),
    badge: tierHasFeature(business.planTier, "staffExtras"),
    ...await askedMarks(context, pageId, () => phoneSections(context.env.DB, pageId, business.planTier, { device: context.req.query("device") })) });
});

// The wait is per business; any branch's owner app with page:edit can set it (a cashier phone is locked out of owner routes).
// The Late badge is on the cashier screen, a tier 4 staff extra, so setting the wait is too.
router.put(lateOrders, async (context) => {
  const denied = await authorizeBranch(context, "staffExtras");
  if (denied) return denied;
  const body = await input(context, z.object({ minutes: z.number().int().min(LATE_MINUTES_MIN).max(LATE_MINUTES_MAX) }).strict());
  await setLateMinutes(context.env.DB, context.req.param("businessId") ?? "", body.minutes, new Date().toISOString());
  return context.json({ minutes: body.minutes });
});

// The countdown is part of confirming orders, so any tier that rings can set it (not a staff extra like the Late badge).
const readyBuffer = "/owner/businesses/:businessId/pages/:pageId/ready-buffer";
router.get(readyBuffer, async (context) => {
  const denied = await authorizeBranch(context, "cashierRing");
  if (denied) return denied;
  context.header("cache-control", "private, no-store");
  return context.json(await getCountdown(context.env.DB, context.req.param("businessId") ?? ""));
});
router.put(readyBuffer, async (context) => {
  const denied = await authorizeBranch(context, "cashierRing");
  if (denied) return denied;
  // Either field or both: a save carries only what the owner changed, so an owner app that knows only `minutes` keeps the other.
  const body = await input(context, z.object({ minutes: z.number().int().min(READY_BUFFER_MIN).max(READY_BUFFER_MAX).optional(),
    defaultMinutes: z.number().int().min(DEFAULT_READY_OFF).max(DEFAULT_READY_MAX).optional() }).strict()
    .refine((value) => value.minutes !== undefined || value.defaultMinutes !== undefined));
  const businessId = context.req.param("businessId") ?? "", now = new Date().toISOString();
  if (body.minutes !== undefined) await setReadyBuffer(context.env.DB, businessId, body.minutes, now);
  if (body.defaultMinutes !== undefined) await setDefaultReadyMinutes(context.env.DB, businessId, body.defaultMinutes, now);
  return context.json(body);
});

router.route("/", orderLimitsRouter);
router.route("/", orderStopsRouter);

export default router;
