// Owns what the owner's Home needs to say about one page, in one read (docs/specs/ui-refactor/HOME_SCREEN.md): whether the
// page is live, whether saved changes wait to be published, whether any staff phone can ring, today's orders and money, and
// the one short fact on a tile. Counts only, never a guest's name or number. A team member gets only what their grants on the
// page allow (null for the rest). Excludes who may ask (routes/owner-home.ts) and the screen (apps/owner/screens/overview.tsx).
import type { D1Database } from "@cloudflare/workers-types";
import { tierHasFeature, type PlanFeature } from "./entitlements";
import { DomainError } from "./errors";
import { operatingPageCondition } from "./operating-pages";
import { CATALOG_BEHIND_SQL, PAGE_BEHIND_SQL } from "./page-behind";
import { dayIn, hourIn } from "./order-book";
import { summarise } from "./order-day-summary";
import type { SavedOrder } from "./order-records";
import { readOrderStops } from "./order-stops";

export type HomeSummary = {
  live: boolean;
  /** NexTap turned the page off (taken down or temporarily disabled). The owner's own planned closing is not this. */
  takenDown: boolean;
  /** Saved page or product changes customers do not see yet; false before the first publish. */
  unpublished: boolean;
  draftRevision: number;
  canPublish: boolean;
  /** Whether a staff phone is connected to ring for orders: "none" only on a live page with something to order; null when
   *  that does not apply to this person or page. */
  staffPhone: "ready" | "none" | null;
  /** Today in the café's time: orders, those not yet answered, and the confirmed money; null without orders or the grant. */
  today: { orders: number; waiting: number; money: Record<string, number> } | null;
  soldOut: number;
  /** The next day a planned change starts, and how many start then. */
  planned: { day: string; count: number; today: string } | null;
  /** Wi-Fi sign-ups today. */
  signups: number | null;
  /** Tiles whose screen is not in the business's plan. */
  locked: PlanFeature[];
};

type Row = {
  draftRevision: number; availability: string; published: string | null; timezone: string | null; planTier: string | null;
  operates: number; plannedClosing: number; kind: string | null; capabilities: string | null; pageChanged: number; catalogChanged: number; soldOut: number; phones: number;
};

export async function readOwnerHome(db: D1Database, book: { history(): Promise<SavedOrder[]> }, input: {
  businessId: string; pageId: string; identityId: string; demoOwner: boolean; now: Date;
}): Promise<HomeSummary> {
  const { businessId, pageId, now } = input, nowIso = now.toISOString();
  const row = await db.prepare(`SELECT p.draft_revision AS draftRevision, p.availability_state AS availability, p.published_publication_id AS published,
      CASE WHEN p.availability_state='unavailable' THEN EXISTS (SELECT 1 FROM page_schedules s
        WHERE s.page_id=p.id AND s.schedule_kind='availability_override' AND json_extract(s.published_json,'$.state')='closed'
          AND (s.state='active' OR (s.state='scheduled' AND s.starts_at_utc<=? AND s.ends_at_utc>?))) ELSE 0 END AS plannedClosing,
      p.timezone, b.plan_tier AS planTier, CASE WHEN ${operatingPageCondition("p")} THEN 1 ELSE 0 END AS operates, m.membership_kind AS kind,
      (SELECT group_concat(g.capability) FROM owner_page_grants g WHERE g.membership_id=m.id AND g.business_id=b.id AND g.page_id=p.id AND g.active=1) AS capabilities,
      (${PAGE_BEHIND_SQL}) AS pageChanged,
      (${CATALOG_BEHIND_SQL}) AS catalogChanged,
      (SELECT COUNT(*) FROM catalog_sold_out so WHERE so.page_id=p.id AND so.until_utc>?) AS soldOut,
      (SELECT COUNT(*) FROM pager_push_subscriptions ps LEFT JOIN counter_locks l ON l.id=ps.counter_lock_id
        WHERE ps.page_id=p.id AND (ps.counter_lock_id IS NULL OR l.revoked_at IS NULL)) AS phones
    FROM business_pages p JOIN businesses b ON b.id=p.business_id
    LEFT JOIN owner_memberships m ON m.business_id=b.id AND m.identity_id=? AND m.active=1
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`)
    .bind(nowIso, nowIso, nowIso, input.identityId, pageId, businessId).first<Row>();
  if (!row) throw new DomainError("page_not_found", 404);
  const owner = input.demoOwner || row.kind === "owner";
  const granted = new Set(row.capabilities?.split(",") ?? []);
  const may = (capability: string) => owner || granted.has(capability);
  const has = (feature: PlanFeature) => tierHasFeature(row.planTier, feature);
  const zone = row.timezone || "Africa/Cairo";
  const today = dayIn(now.getTime(), zone);
  const turnedOff = row.availability === "takedown" || (row.availability === "unavailable" && !row.plannedClosing);
  const live = Boolean(row.published) && !turnedOff;
  const takesOrders = row.operates === 1 && has("cashierRing");

  let staffPhone: HomeSummary["staffPhone"] = null;
  if (takesOrders && live && may("page:edit")) {
    // The order types are read only when no phone is connected: a page with nothing to order needs none.
    staffPhone = Number(row.phones) > 0 ? "ready" : (await readOrderStops(db, businessId, pageId, now)).orderTypes.length > 0 ? "none" : null;
  }
  let orders: HomeSummary["today"] = null;
  if (takesOrders && may("page:edit")) {
    // Today's orders are all still on the order book's rows: no day's records are read.
    const summary = summarise((await book.history()).filter((order) => dayIn(order.at, zone) === today), (at) => hourIn(at, zone));
    orders = { orders: summary.orders, waiting: Math.max(0, summary.orders - summary.confirmed - summary.cancelled - summary.ignored), money: summary.sales.total };
  }
  let planned: HomeSummary["planned"] = null;
  if (may("schedule:manage")) {
    const rows = await db.prepare("SELECT starts_at_utc AS at FROM page_schedules WHERE page_id=? AND state='scheduled' AND starts_at_utc>? ORDER BY starts_at_utc LIMIT 20")
      .bind(pageId, nowIso).all<{ at: string }>();
    const days = (rows.results ?? []).map((each) => dayIn(Date.parse(each.at), zone));
    if (days[0]) planned = { day: days[0], count: days.filter((day) => day === days[0]).length, today };
  }
  let signups: number | null = null;
  if (may("leads:read")) {
    const rows = await db.prepare("SELECT created_at AS at FROM wifi_leads WHERE page_id=? AND created_at>=? AND expires_at>? LIMIT 500")
      .bind(pageId, new Date(now.getTime() - 48 * 3_600_000).toISOString(), nowIso).all<{ at: string }>();
    signups = (rows.results ?? []).filter((each) => dayIn(Date.parse(each.at), zone) === today).length;
  }
  const locked: PlanFeature[] = (["catalog", "cashierRing", "loyalty"] as const).filter((feature) => !has(feature));
  return {
    live, takenDown: turnedOff,
    unpublished: live && (row.pageChanged === 1 || (has("catalog") && row.catalogChanged === 1)),
    draftRevision: Number(row.draftRevision), canPublish: may("page:publish"), staffPhone, today: orders,
    soldOut: Number(row.soldOut), planned, signups, locked,
  };
}
