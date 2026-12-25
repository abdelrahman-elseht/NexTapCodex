// Owns "Sold out today" over HTTP: the owner's switch (catalog and publish rights) and a cashier phone's list and switch
// (any signed-in cashier; CASHIER.md "Sold out today"). Both save at once and republish the live page. Rules, storage and
// the cashier's list: domain/catalog-sold-out.ts. Mounted from routes/owner-catalog.ts, behind the /owner/* cashier gate.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { liveSoldOutList, setProductSoldOut } from "../domain/catalog-sold-out";
import { DomainError } from "../domain/errors";
import { republishLivePage } from "../domain/schedule-republish";
import { requireCounter } from "./owner-counter";
import { authorizeOwnerRoute, identifier, input, namedRefusal, requireCatalogEntitlement, type OwnerContext } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const owner = "/owner/businesses/:businessId/pages/:pageId";
const change = z.object({ soldOut: z.boolean(), idempotencyKey: identifier }).strict();

/** "Sold out today" for one item: live at once (the live page is republished) and off again at 04:00 branch time. It is not
 *  part of the catalog draft, so unpublished menu edits stay unpublished. A failed republish keeps the change; the page
 *  shows it on its next publish, and the answer says so (publishError). */
async function mark(context: OwnerContext, body: z.infer<typeof change>, liveOnly = false) {
  const businessId = context.req.param("businessId") ?? "";
  const pageId = context.req.param("pageId") ?? "";
  const result = await setProductSoldOut(context.env.DB, { businessId, pageId, productId: context.req.param("productId") ?? "",
    soldOut: body.soldOut, now: new Date(), liveOnly });
  try {
    const publication = await republishLivePage(context.env, { businessId, pageId, actorId: context.get("ownerActor")!.identityId,
      idempotencyKey: body.idempotencyKey }, "sold-out-republish");
    return context.json({ ...result, live: publication !== null });
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    return context.json({ ...result, live: false, publishError: error.code });
  }
}

router.put(owner + "/catalog/products/:productId/sold-out", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const pagePublishDenied = await authorizeOwnerRoute(context, "page:publish", "page-publish");
  if (pagePublishDenied) return namedRefusal(context, pagePublishDenied, "needs_publish_sold_out");
  return mark(context, await input(context, change));
});

// On a cashier phone the PIN is the right: the phone is locked, and a cashier must be signed in.
async function requireSoldOutCashier(context: OwnerContext): Promise<Response | null> {
  const denied = await requireCounter(context, "phone");
  if (denied) return denied;
  if (!context.get("counterLock")!.cashierId) return context.json({ error: "cashier_sign_in_required" }, 401);
  await requireCatalogEntitlement(context);
  return null;
}

router.get(owner + "/counter/sold-out", async (context) => {
  const denied = await requireSoldOutCashier(context);
  if (denied) return denied;
  context.header("cache-control", "private, no-store");
  return context.json(await liveSoldOutList(context.env.DB, context.req.param("businessId") ?? "", context.req.param("pageId") ?? "", new Date()));
});

router.put(owner + "/counter/sold-out/:productId", async (context) => {
  const denied = await requireSoldOutCashier(context);
  if (denied) return denied;
  return mark(context, await input(context, change), true);
});

export default router;
