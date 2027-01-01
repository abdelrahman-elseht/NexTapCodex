// Owns the one D1 call an order starts with (routes/pager.ts): the page its slug names, its live settings, and what the
// published snapshot says about prices and order times, and in the same batch the page's staff phones (pager-push.ts holds
// them for the ring and the push). The snapshot's part is held per Worker isolate (order-page-memory.ts), so the menu is
// only opened in D1 when another publication went live. Excludes the plan checks and everything done with these values.
import type { D1Database } from "@cloudflare/workers-types";
import { operatingPageCondition } from "./operating-pages";
import { heldSnapshot, holdSnapshot, rememberedPage, rememberPage, type SnapshotValues } from "./order-page-memory";
import { PRICING_PATHS } from "./order-pricing";
import { holdsPagerPhones, pagerPhonesBySlug } from "./pager-push";

/** `demoPage`: the local demo's own page, which takes orders before it is published and reads its draft's offers.
 * `offers`: the order names checkout offers. `wantsPrice`: every line has its item id. */
export type OrderPageAsk = { demoPage: boolean; offers: boolean; wantsPrice: boolean };

type PageRow = SnapshotValues & { pageId: string; publicationId: string | null; businessId: string; planTier: string | null; tableCount: number | null; ringRemote: number | null; loyaltyOn: number | null; groupStamps: string | null; stampsNeeded: number | null;
  tableWaitingMax: number | null; phoneGapMinutes: number | null; readyBuffer: number | null; defaultReady: number | null; timezone: string | null; language: string | null; stops: string | null };

/** The page as an order reads it, or null when the slug names none that takes orders. */
export async function readOrderPage(db: D1Database, slug: string, asked: OrderPageAsk) {
  const { demoPage } = asked;
  // The business's order limits (business_counter_settings) come with the page, so the order path adds no D1 round trip.
  // So does what prices the order: the published page's catalog, live offers, charges and checkout offers in one
  // json_extract (order-pricing.ts PRICING_PATHS). An unpriced order with offers reads the page's checkout offers instead:
  // the published ones, or the draft's on the demo page (which may have no published page yet). A menu with times is used
  // for an order without item ids too, to refuse an item outside its time by its name. The published ordering plan and the
  // running stops come in the same read (order-closed.ts).
  // ?4 is the publication held for this slug: while it is still the live one, D1 does not open the snapshot at all.
  // Everything else is read live on every order. On a miss every snapshot value is asked, whatever this order needs, so
  // what is held serves any later order. The demo page is never held.
  const kept = demoPage ? undefined : heldSnapshot(slug);
  const read = db.prepare(`SELECT p.id AS pageId,p.published_publication_id AS publicationId,p.business_id AS businessId,b.plan_tier AS planTier,ps.table_count AS tableCount,cs.ring_remote AS ringRemote,lp.enabled AS loyaltyOn,lp.group_stamps AS groupStamps,lp.stamps_needed AS stampsNeeded,
      bcs.table_waiting_max AS tableWaitingMax,bcs.phone_gap_minutes AS phoneGapMinutes,bcs.ready_buffer_minutes AS readyBuffer,bcs.default_ready_minutes AS defaultReady,p.timezone AS timezone,p.language AS language,
      os.stops_json AS stops,
      CASE WHEN p.published_publication_id IS NOT ?4 THEN json_extract(pp.snapshot_json,${PRICING_PATHS.map((path) => `'${path}'`).join(",")}) END AS pricing,
      CASE WHEN p.published_publication_id IS NOT ?4 THEN json_type(pp.snapshot_json,'$.catalog.menuTimes')='array' END AS menuTimes,
      CASE WHEN p.published_publication_id IS NOT ?4 THEN json_extract(pp.snapshot_json,'$.profile.orderPlan') END AS orderPlan,
      CASE WHEN p.published_publication_id IS NOT ?4 THEN json_extract(pp.snapshot_json,'$.profile.orderRemote') END AS orderRemote,
      CASE WHEN p.published_publication_id IS NOT ?4 THEN json_extract(pp.snapshot_json,'$.profile.language') END AS shownLanguage,
      CASE WHEN p.published_publication_id IS NOT ?4 THEN json_extract(pp.snapshot_json,'$.profile.presentation.preset.id') END AS presetId,
      CASE WHEN ?2=1 THEN CASE WHEN ?3=1 THEN (SELECT json_extract(d.content_json,'$.orderDeals') FROM page_sections d WHERE d.page_id=p.id AND d.section_kind='profile-view') END
        WHEN p.published_publication_id IS NOT ?4 THEN json_extract(pp.snapshot_json,'$.profile.orderDeals') END AS deals
    FROM slug_registry s
    JOIN business_pages p ON p.id=s.page_id JOIN businesses b ON b.id=p.business_id
    LEFT JOIN page_pager_settings ps ON ps.page_id=p.id LEFT JOIN page_counter_settings cs ON cs.page_id=p.id
    LEFT JOIN loyalty_programs lp ON lp.business_id=p.business_id LEFT JOIN business_counter_settings bcs ON bcs.business_id=p.business_id
    LEFT JOIN page_publications pp ON pp.id=p.published_publication_id LEFT JOIN page_order_stops os ON os.page_id=p.id
    WHERE s.slug=?1 AND ${operatingPageCondition("p")} AND (p.published_publication_id IS NOT NULL OR ?2=1) AND p.deleted_at IS NULL
      AND p.availability_state='available' AND b.status='active'`).bind(slug, demoPage ? 1 : 0, asked.offers ? 1 : 0, kept?.publicationId ?? null);
  // The phones come with the page unless this isolate already holds a fresh list of them.
  const known = rememberedPage(slug);
  const phones = known && holdsPagerPhones(known) ? null : pagerPhonesBySlug(db, slug);
  let row: PageRow | null;
  if (phones) {
    const [pages, listed] = await db.batch<unknown>([read, phones.statement]);
    row = (pages!.results[0] ?? null) as PageRow | null;
    if (row) phones.hold(row.pageId, listed!.results);
  } else row = await read.first<PageRow>();
  if (!row) return null;
  rememberPage(slug, row.pageId);
  const same = kept !== undefined && kept.publicationId === row.publicationId;
  if (!same && !demoPage && row.publicationId) holdSnapshot(slug, row.publicationId, row);
  const snapshot = same ? kept.values : row;
  // Each order takes only what it asked for: the catalog when every line has its item id or the menu has times, and the
  // published deals for offers on an order without ids (the demo page's are its draft's).
  return { ...row, ...snapshot, pricing: asked.wantsPrice || snapshot.menuTimes ? snapshot.pricing : null,
    deals: demoPage ? row.deals : asked.offers && !asked.wantsPrice ? snapshot.deals : null };
}
