// Owns the owner's late-order setting routes (minutes before an unanswered order shows "Late" on the cashier screen):
// read and save for a branch's owner app. The cashier phone reads the same value from routes/owner-counter.ts. Rule and
// limits: domain/late-order.ts. Mounted in routes/domain.ts; it also mounts the owner's order limits
// (routes/owner-order-limits.ts), which share the per-business table business_counter_settings.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { getLateMinutes, setLateMinutes } from "../domain/late-order-settings";
import { LATE_MINUTES_MAX, LATE_MINUTES_MIN } from "../domain/late-order";
import { authorizeBranch } from "./owner-pager";
import { input } from "./owner-route-helpers";
import orderLimitsRouter from "./owner-order-limits";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const lateOrders = "/owner/businesses/:businessId/pages/:pageId/late-orders";

router.get(lateOrders, async (context) => {
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  context.header("cache-control", "private, no-store");
  return context.json({ minutes: await getLateMinutes(context.env.DB, context.req.param("businessId") ?? "") });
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
