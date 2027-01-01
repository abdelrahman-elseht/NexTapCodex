// Owns the staff's live connection for orders that rang no phone (docs/specs/ui-refactor/UNRUNG_ORDERS.md): one WebSocket from
// the cashier's phone or from the owner app, behind the same sign-in and page checks as their other order reads and with the
// app's own Origin, handed to the page's order book object (order-book-unrung.ts). Without the object it answers 501. The
// same address asked as a plain request runs the same sign-in and page checks and answers 426: how an app learns why its
// connection was refused (apps/owner/unrung/live.ts askAccess).
import { Hono, type Context } from "hono";
import { getCookie } from "hono/cookie";
import type { AppVariables, Env } from "../env";
import { hasOwnOrigin } from "../security/request-guards";
import { counterTokenHash } from "../domain/loyalty-keys";
import { OWNER_SESSION_COOKIE, sessionDigest } from "../security/owner-sign-in";
import { COUNTER_COOKIE, requireCounter } from "./owner-counter";
import { branchAccess } from "./owner-pager";
import type { StaffRole } from "../order-book-unrung";

type App = { Bindings: Env; Variables: AppVariables };
const page = "/owner/businesses/:businessId/pages/:pageId";
const router = new Hono<App>();
/** A WebSocket can send no headers of its own, so the owner app names its revision fences (small numbers) in the address. */
const fenceNames = { "x-owner-grant-revision": "g", "x-owner-service-revision": "s", "x-owner-assignment-revision": "a",
  "x-owner-module-revision": "m", "x-owner-page-grant-revision": "pg" } as Record<string, string>;

const upgrading = (context: Context<App>) => context.req.header("Upgrade") === "websocket";
const plain = (context: Context<App>) => context.json({ error: "websocket_required" }, 426);
/** A browser names its page's Origin on every WebSocket; a plain same-origin read carries none, and another site cannot
 * read its answer. */
const crossSite = (context: Context<App>) => upgrading(context) && !hasOwnOrigin(context.req.raw)
  ? context.json({ error: "cross_site_request" }, 403) : null;

/** What lets this connection carry the staff's taps too (order-book-staff-calls.ts): its cookies' hashes, never the cookies. */
async function signIn(context: Context<App>): Promise<Record<string, string>> {
  const session = getCookie(context, OWNER_SESSION_COOKIE, "host"), counter = getCookie(context, COUNTER_COOKIE);
  if (!session || context.env.STAFF_LINE === "off") return {};
  return { "x-live-session": await sessionDigest(session), "x-live-origin": new URL(context.req.url).origin, ...(counter ? { "x-live-counter": await counterTokenHash(counter) } : {}) };
}

/** `phone`: which phone this screen is on and its waiter tables, so it rings for the orders that phone's push rings for
 * (domain/staff-ring.ts). The owner app names its alerts' id (`d`); it only narrows what this signed-in screen is sent. */
async function open(context: Context<App>, pageId: string, role: StaffRole, cashierPhone: boolean, phone: Record<string, string>): Promise<Response> {
  // `c`: this app asks for the waiting orders it does not hold (order-book-unrung.ts); an older app sends none
  const book = context.env.ORDER_BOOK;
  if (!book) return context.json({ error: "live_unavailable" }, 501);
  const query = new URLSearchParams({ page: pageId, role, cashierPhone: cashierPhone ? "1" : "0", ...phone, ...(context.req.query("c") === "1" ? { c: "1" } : {}) });
  return await book.get(book.idFromName(pageId)).fetch(`https://order-book/staff?${query}`, { headers: { Upgrade: "websocket", ...await signIn(context) } }) as unknown as Response;
}

router.get(page + "/counter/live", async (context) => {
  const denied = crossSite(context) ?? await requireCounter(context, "ring");
  if (denied) return denied;
  if (!upgrading(context)) return plain(context);
  const lock = context.get("counterLock")!;
  return open(context, lock.pageId, "cashier", true, { lock: lock.id, ...(lock.cashierTables ? { tables: lock.cashierTables } : {}) });
});

router.get(page + "/pager/live", async (context) => {
  const early = crossSite(context);
  if (early) return early;
  const access = await branchAccess(context, "cashierRing", (name) => context.req.query(fenceNames[name] ?? ""));
  if ("denied" in access) return access.denied;
  if (!upgrading(context)) return plain(context);
  const pageId = context.req.param("pageId") ?? "";
  // With no cashier phone set up the owner is shown a new order at once, not after the cashier's three minutes.
  const cashier = await context.env.DB.prepare("SELECT 1 AS x FROM counter_locks WHERE page_id=? AND revoked_at IS NULL LIMIT 1").bind(pageId).first();
  const device = context.req.query("d") ?? "";
  return open(context, pageId, "owner", !!cashier, /^[A-Za-z0-9_-]{1,100}$/.test(device) ? { device } : {});
});

export default router;
