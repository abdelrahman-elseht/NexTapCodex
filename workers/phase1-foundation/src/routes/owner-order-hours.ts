// Owns the owner's "Busiest hours" read: orders per local hour from the nightly totals (domain/order-hours.ts). Mounted
// from owner.ts, behind the same "See analytics" access as the tap report (tracking:manage).
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { ORDER_HOURS_MAX_DAYS, pageOrderHours } from "../domain/order-hours";
import { authorizeOwnerRoute } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const owner = "/owner/businesses/:businessId/pages/:pageId";
const router = new Hono<App>();

// lastDays: the last N days on the café's own calendar (the owner app asks for 7).
router.get(owner + "/orders/hours", async (context) => {
  const denied = await authorizeOwnerRoute(context, "tracking:manage");
  if (denied) return denied;
  const query = z.object({ lastDays: z.coerce.number().int().min(1).max(ORDER_HOURS_MAX_DAYS).default(7) }).parse(context.req.query());
  const report = await pageOrderHours(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    pageId: context.req.param("pageId") ?? "", lastDays: query.lastDays });
  return report ? context.json(report) : context.notFound();
});

export default router;
