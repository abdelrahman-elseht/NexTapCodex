// Owns the live connection of a friend in a group order: a phone that showed its code to the phone that orders
// (public/profile-assets/site/group-after.js) waits here for its own stamp. It names the ids of codes it showed and proves that it made
// them (domain/order-book-friends.ts madeBy), so a phone that only scanned a code gets nothing here. What it hears is its card's count,
// the free item's one-time code when the stamp filled the card, and a view-only token (domain/loyalty-friend-news.ts), as the guest who
// ordered gets for the number they typed. Excludes the orders' own connections (pager-ready.ts) and the stamps (domain/loyalty-guest.ts).
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { FRIEND_CODE, FRIEND_PROOF, madeBy, MAX_FRIEND_CODES } from "../domain/order-book-friends";
import { featureMinimumTier, tierHasFeature } from "../domain/entitlements";
import { pagePlanOfSlug } from "../domain/pager-order-guard";

const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// The ids, and the proof after them, are the WebSocket's protocols, which keeps them out of addresses and logs. One D1 read. FRIEND_STAMPS "off" switches it
// off: phones stop asking after two tries and nothing else changes. Its own limit per address ("friend:"), so a table of friends
// never uses up the checks of the café's other guests.
router.get("/api/pager/:slug/friend", async (c) => {
  if (c.req.header("Upgrade") !== "websocket") return c.json({ error: "websocket_required" }, 426);
  const codes = (c.req.header("Sec-WebSocket-Protocol") ?? "").split(",").map((code) => code.trim()), slug = c.req.param("slug");
  const proof = codes.pop() ?? "";
  if (!codes.length || codes.length > MAX_FRIEND_CODES || !codes.every((code) => FRIEND_CODE.test(code)) || !FRIEND_PROOF.test(proof) || slug.length > 120 || !await madeBy(proof, codes)) return c.json({ error: "invalid_request" }, 400);
  if (!c.env.ORDER_BOOK || c.env.FRIEND_STAMPS === "off") return c.json({ error: "live_unavailable" }, 501);
  const limiter = c.env.PAGER_ORDER_IP_LIMITER ?? c.env.PAGER_IP_LIMITER;
  if (limiter && !(await limiter.limit({ key: `friend:${c.req.header("CF-Connecting-IP") ?? "unknown"}:${slug}` })).success) {
    return c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  }
  const page = await pagePlanOfSlug(c.env.DB, slug);
  if (!page) return c.json({ error: "not_found" }, 404);
  // Group orders come with tier 2; the local and hosted demo page is the showcase, as in the order route.
  const demoPage = c.env.APP_ENV === "local" && slug === c.env.LOCAL_DEMO_PAGE_SLUG;
  if (!demoPage && !tierHasFeature(page.planTier, "groupOrders")) return c.json({ error: "feature_not_entitled", feature: "groupOrders", requiredTier: featureMinimumTier("groupOrders") }, 403);
  const { pageId } = page;
  return await c.env.ORDER_BOOK.get(c.env.ORDER_BOOK.idFromName(pageId)).fetch(`https://order-book/friend?${new URLSearchParams({ page: pageId })}`,
    { headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": codes.join(", ") } }) as unknown as Response;
});

export default router;
