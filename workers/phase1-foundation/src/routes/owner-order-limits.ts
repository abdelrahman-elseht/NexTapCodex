// Owns the owner's guest-order limit routes (orders one table can have waiting at once, minutes before the same phone can
// send another order): read and save for a branch's owner app. The order route applies them (routes/pager.ts,
// domain/pager-order-guard.ts). Limits: domain/order-limits.ts. Mounted from routes/owner-late-orders.ts (so routes/domain.ts stays
// within its line budget), behind the same /owner/* cashier gate.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { getOrderLimits, setOrderLimits } from "../domain/late-order-settings";
import { PHONE_GAP_MAX, PHONE_GAP_MIN, TABLE_WAITING_MAX, TABLE_WAITING_MIN } from "../domain/order-limits";
import { authorizeBranch } from "./owner-pager";
import { input } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const orderLimits = "/owner/businesses/:businessId/pages/:pageId/order-limits";

router.get(orderLimits, async (context) => {
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  context.header("cache-control", "private, no-store");
  return context.json(await getOrderLimits(context.env.DB, context.req.param("businessId") ?? ""));
});

// The limits are per business; any branch's owner app with page:edit can set them (a cashier phone is locked out of owner routes).
// Setting them is a tier 4 staff extra; below it the defaults apply.
router.put(orderLimits, async (context) => {
  const denied = await authorizeBranch(context, "staffExtras");
  if (denied) return denied;
  const body = await input(context, z.object({
    tableWaitingMax: z.number().int().min(TABLE_WAITING_MIN).max(TABLE_WAITING_MAX),
    phoneGapMinutes: z.number().int().min(PHONE_GAP_MIN).max(PHONE_GAP_MAX),
  }).strict());
  await setOrderLimits(context.env.DB, context.req.param("businessId") ?? "", body, new Date().toISOString());
  return context.json({ tableWaitingMax: body.tableWaitingMax, phoneGapMinutes: body.phoneGapMinutes });
});

export default router;
