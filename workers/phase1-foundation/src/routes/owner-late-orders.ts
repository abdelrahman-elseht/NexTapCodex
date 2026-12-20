// Owns the owner's late-order setting routes (minutes before an unanswered order shows "Late" on the cashier screen):
// read and save for a branch's owner app. The cashier phone reads the same value from routes/owner-counter.ts. Rule and
// limits: domain/late-order.ts. Also the guest's countdown buffer (PUT /ready-buffer). Mounted in routes/domain.ts; it also mounts the owner's order limits
// (routes/owner-order-limits.ts), which share the per-business table business_counter_settings.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { getLateMinutes, getReadyBuffer, setLateMinutes, setReadyBuffer } from "../domain/late-order-settings";
import { LATE_MINUTES_MAX, LATE_MINUTES_MIN, READY_BUFFER_MAX, READY_BUFFER_MIN } from "../domain/late-order";
import { authorizeBranch } from "./owner-pager";
import { tierHasFeature } from "../domain/entitlements";
import { authorizeOwnerRoute, input } from "./owner-route-helpers";
import orderLimitsRouter from "./owner-order-limits";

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
  const businessId = context.req.param("businessId") ?? "";
  return context.json({ minutes: await getLateMinutes(context.env.DB, businessId), badge: tierHasFeature(business.planTier, "staffExtras"),
    readyBufferMinutes: await getReadyBuffer(context.env.DB, businessId) });
});

// The guest's countdown buffer (owner, Dec 20): minutes added to an order's longest item preparation time. Per business,
// set from any branch's owner app; the guest's pager comes with live orders to the cashier (tier 3), so the buffer does too.
router.put("/owner/businesses/:businessId/pages/:pageId/ready-buffer", async (context) => {
  const denied = await authorizeBranch(context, "cashierRing");
  if (denied) return denied;
  const body = await input(context, z.object({ minutes: z.number().int().min(READY_BUFFER_MIN).max(READY_BUFFER_MAX) }).strict());
  await setReadyBuffer(context.env.DB, context.req.param("businessId") ?? "", body.minutes, new Date().toISOString());
  return context.json({ minutes: body.minutes });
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

router.route("/", orderLimitsRouter);

export default router;
