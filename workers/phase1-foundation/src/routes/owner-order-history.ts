// Owns the owner app's read of a page's order history (domain/order-history.ts): money and counts by day, and the full
// orders with customers' names and numbers. Behind the owner's sign-in and `page:edit` on that page of that business
// (routes/owner-pager.ts authorizeBranch); a cashier phone's lock and another business's owner are refused. No plan check:
// a café that moved down a plan still reads what it sold. Never cached, never logged.
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { orderBook } from "../domain/order-book";
import { readHistory } from "../domain/order-history";
import { authorizeBranch } from "./owner-pager";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();

router.get("/owner/businesses/:businessId/pages/:pageId/pager/history", async (context) => {
  context.header("cache-control", "private, no-store");
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const before = context.req.query("before");
  if (before !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(before)) return context.json({ error: "invalid_request" }, 400);
  const pageId = context.req.param("pageId") ?? "";
  const page = await context.env.DB.prepare("SELECT timezone FROM business_pages WHERE id=?").bind(pageId).first<{ timezone: string | null }>();
  return context.json(await readHistory(context.env.DB, orderBook(context.env, pageId), pageId, { timeZone: page?.timezone || "Africa/Cairo", before }));
});

export default router;
