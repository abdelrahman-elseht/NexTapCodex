// Owns the owner app's Share route: one branch page's profile QR details (canonical /b/{slug} address, live state, the
// business's QR style and brand logo file), and with `?waiter` the waiter page's address. Mounted in routes/domain.ts after the owner router, whose middleware signs the
// owner in. The QR is drawn in the browser; this route never renders it. Rules live in domain/qr-share.ts.
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { staticWaiterPageKey } from "../domain/public-static-host";
import { getBusinessQrShare } from "../domain/qr-share";
import { authorizeOwnerRoute } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const owner = "/owner/businesses/:businessId/pages/:pageId";
const router = new Hono<App>();

router.get(owner + "/share", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:read");
  if (denied) return denied;
  const share = await getBusinessQrShare(context.env, context.req.param("businessId") ?? "", context.req.param("pageId") ?? "");
  const page = share.pages[0];
  if (!page) return context.json({ error: "not_found" }, 404);
  // The style is staff's; owners only read it. The logo comes from the existing preview media route.
  const answer = { businessName: share.businessName, style: share.style, logoFile: share.logoFile, page };
  // `?waiter` (the Pager devices screen) also gives the waiter page's address. That page exists exactly when its static copy
  // does: publish writes it for tier 2 and up, with a menu and table orders (domain/public-static-host.ts).
  if (context.req.query("waiter") === undefined) return context.json(answer);
  const exists = page.live && page.url !== null && await context.env.PUBLIC_OUTPUT.head(staticWaiterPageKey(page.slug)) !== null;
  return context.json({ ...answer, waiterUrl: exists ? `${page.url}/waiter` : null });
});

export default router;
