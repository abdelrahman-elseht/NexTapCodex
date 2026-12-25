// Owns the owner app's Home read (domain/owner-home.ts): one request for what Home says about a page. Behind the owner's
// sign-in and `page:read` on that page; a cashier phone's lock is refused before it gets here. Never cached. Mounted in
// routes/domain.ts after the owner router, whose middleware signs the owner in.
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { orderBook } from "../domain/order-book";
import { readOwnerHome } from "../domain/owner-home";
import { authorizeOwnerRoute } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();

router.get("/owner/businesses/:businessId/pages/:pageId/home", async (context) => {
  context.header("cache-control", "private, no-store");
  const denied = await authorizeOwnerRoute(context, "page:read");
  if (denied) return denied;
  const actor = context.get("ownerActor")!;
  const pageId = context.req.param("pageId") ?? "";
  // Opened only if Home asks for orders: the tests' D1 book starts its schema as soon as it is made, and a page without
  // orders would leave that running after the answer.
  const book = { history: () => orderBook(context.env, pageId).history() };
  return context.json(await readOwnerHome(context.env.DB, book, {
    businessId: context.req.param("businessId") ?? "", pageId, identityId: actor.identityId, demoOwner: actor.isLocalDemoOwner === true, now: new Date(),
  }));
});

export default router;
