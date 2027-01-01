// Owns "Stop orders": the owner or the cashier stops one order type, or all the live page offers, for 30 minutes, for the rest of today
// (until 04:00 café time, like "Sold out today") or until turned on again. Stored in page_order_stops (migration 0057), with
// the server's own times; a stop ends by comparing `until` with the clock, so no job clears it, and an ended one is dropped
// at the next write. Guests learn of it from the second line of the page's version file (public-static-version.ts), which
// only a page that follows order times gets. Excludes the routes (routes/owner-order-stops.ts) and refusing an order
// (domain/order-closed.ts).
//
// Map: ORDER_STOP_TYPES, STOP_DURATIONS, ORDER_PLAN_ON_PATH, activeStops, stopsLine, stopsAfterStop, stopsAfterResume,
// readOrderStops, writeOrderStops, clearOrderStops, restoreOrderStops.
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { siteCartSettings } from "../profile-ui/site/site-cart-settings";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import { soldOutResetAt } from "./catalog-sold-out";
import { DomainError } from "./errors";

/** The history rows of a change. */
export const STOPPED = "page.order_stops.stop", RESUMED = "page.order_stops.resume";

/** The order types as the guest's cart names them. */
export const ORDER_STOP_TYPES = ["dine_in", "delivery", "pickup"] as const;
export type OrderStopType = typeof ORDER_STOP_TYPES[number];
export const STOP_DURATIONS = ["30_minutes", "today", "until_on"] as const;
export type StopDuration = typeof STOP_DURATIONS[number];
/** Times in ms. `until` null lasts until someone turns the type on again. */
export type OrderStops = Partial<Record<OrderStopType, { from: number; until: number | null }>>;
/**
 * A delivery or pickup receipt may already be open when the owner stops orders or publishes shorter times: for this long
 * after either, its order is still taken (domain/order-closed.ts), and the owner app says so under a new stop.
 */
export const BEGUN_BEFORE_MS = 2 * 60_000;

/** In a publication's snapshot: 1 when that published page follows order times, so its script reads stops. */
export const ORDER_PLAN_ON_PATH = "$.profile.orderPlan.on";

/** Turning on "all" clears every stored type, offered or not. */
const typesOf = (type: OrderStopType | "all"): readonly OrderStopType[] => type === "all" ? ORDER_STOP_TYPES : [type];

/** The stored stops still running at `now`; anything unreadable is no stop. */
export function activeStops(json: string | null | undefined, now: number): OrderStops {
  let stored: OrderStops | null;
  try { stored = JSON.parse(json ?? "null") as OrderStops | null; } catch { return {}; }
  const active: OrderStops = {};
  for (const type of ORDER_STOP_TYPES) {
    const stop = stored?.[type];
    if (stop && Number.isSafeInteger(stop.from) && (stop.until === null || (Number.isSafeInteger(stop.until) && stop.until > now))) {
      active[type] = { from: stop.from, until: stop.until };
    }
  }
  return active;
}

/** The version file's second line: the running stops as JSON, or "" when there are none. */
export function stopsLine(json: string | null | undefined, now: number): string {
  const active = activeStops(json, now);
  return Object.keys(active).length ? JSON.stringify(active) : "";
}

/** The stops after one more. "all" means the types the live page offers: a stop on a hidden type could stay for good.
 *  A type already stopped keeps its `from`, so a longer stop does not restart it. */
export function stopsAfterStop(stops: OrderStops, type: OrderStopType | "all", duration: StopDuration, now: Date, timezone: string,
  offered: readonly OrderStopType[] = ORDER_STOP_TYPES): OrderStops {
  const at = now.getTime();
  const until = duration === "30_minutes" ? at + 30 * 60_000 : duration === "today" ? Date.parse(soldOutResetAt(now, timezone)) : null;
  const next = { ...stops };
  for (const each of type === "all" ? offered : [type]) next[each] = { from: stops[each]?.from ?? at, until };
  return next;
}

export function stopsAfterResume(stops: OrderStops, type: OrderStopType | "all"): OrderStops {
  const next = { ...stops };
  for (const each of typesOf(type)) delete next[each];
  return next;
}

export interface OrderStopsState {
  stops: OrderStops; timezone: string; pageFollowsTimes: boolean;
  /** The order types the live page offers in its cart, none before the first publish; `booking` when pickup is a booking request. */
  orderTypes: OrderStopType[]; booking: boolean;
}

function offeredTypes(profileJson: string | null): Pick<OrderStopsState, "orderTypes" | "booking"> {
  if (!profileJson) return { orderTypes: [], booking: false };
  const profile = JSON.parse(profileJson) as BusinessProfileViewModel;
  // the same rule the guest's cart uses (delivery and pickup need WhatsApp)
  const cart = siteCartSettings({ ...profile, contact: profile.contact ?? {} });
  return { orderTypes: cart.orderModes.map((mode) => mode.id), booking: cart.booking === 1 };
}

/** The running stops, the café's time zone, what the live page offers and whether it reads stops, in one query. */
export async function readOrderStops(db: D1Database, businessId: string, pageId: string, now: Date): Promise<OrderStopsState> {
  const row = await db.prepare(`SELECT p.timezone, s.stops_json AS stopsJson, json_extract(pp.snapshot_json,'${ORDER_PLAN_ON_PATH}') AS followsTimes,
    json_extract(pp.snapshot_json,'$.profile') AS profileJson
    FROM business_pages p LEFT JOIN page_order_stops s ON s.page_id=p.id LEFT JOIN page_publications pp ON pp.id=p.published_publication_id
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(pageId, businessId)
    .first<{ timezone: string | null; stopsJson: string | null; followsTimes: number | null; profileJson: string | null }>();
  if (!row) throw new DomainError("page_not_found", 404);
  return { stops: activeStops(row.stopsJson, now.getTime()), timezone: row.timezone ?? "Africa/Cairo", pageFollowsTimes: row.followsTimes === 1,
    ...offeredTypes(row.profileJson) };
}

export interface StopChangeInput {
  businessId: string; pageId: string; type: OrderStopType | "all"; now: Date;
  /** Who did it, for the history row: a cashier's id or the owner's identity id, and their facts. */
  actor: { id: string; details: Record<string, string | null> };
  /** The history row's id, for a caller that undoes from it (the bot). */
  auditId?: string | undefined;
  /** The caller's statements committed with the change (the static page's queue row). */
  also: D1PreparedStatement[];
}

export function writeOrderStops(db: D1Database,
  input: StopChangeInput & { duration: StopDuration; timezone: string; offered: readonly OrderStopType[] }): Promise<OrderStops> {
  return save(db, input, STOPPED, { duration: input.duration },
    (stops) => stopsAfterStop(stops, input.type, input.duration, input.now, input.timezone, input.offered));
}

export function clearOrderStops(db: D1Database, input: StopChangeInput): Promise<OrderStops> {
  return save(db, input, RESUMED, {}, (stops) => stopsAfterResume(stops, input.type));
}

/** Puts the stops back as they were (`before`), while they still are as the undone change left them; the ones that ended meanwhile stay ended. */
export function restoreOrderStops(db: D1Database, input: Omit<StopChangeInput, "type"> & { before: string; after: string; undone: "stop" | "resume" }): Promise<OrderStops> {
  return save(db, { ...input, type: "all" }, input.undone === "stop" ? RESUMED : STOPPED, {}, (stops) => {
    if (JSON.stringify(stops) !== input.after) throw new DomainError("order_stops_changed", 409);
    return activeStops(input.before, input.now.getTime());
  });
}

/** Writes over the exact row it read, so the owner and a cashier stopping at once cannot undo each other. */
async function save(db: D1Database, input: StopChangeInput, operation: string, details: Record<string, string>,
  change: (stops: OrderStops) => OrderStops): Promise<OrderStops> {
  const at = input.now.toISOString();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const row = await db.prepare("SELECT stops_json AS json FROM page_order_stops WHERE page_id=?").bind(input.pageId).first<{ json: string }>();
    const next = change(activeStops(row?.json, input.now.getTime()));
    const json = JSON.stringify(next);
    const write = row
      ? db.prepare("UPDATE page_order_stops SET stops_json=?, updated_at=? WHERE page_id=? AND stops_json=?").bind(json, at, input.pageId, row.json)
      : db.prepare("INSERT INTO page_order_stops (page_id,stops_json,updated_at) VALUES (?,?,?) ON CONFLICT(page_id) DO NOTHING").bind(input.pageId, json, at);
    // changes() is the write just above: a lost race records nothing and is tried again.
    const history = db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,?,?,'page',?,'succeeded',?,? WHERE changes()=1`)
      .bind(input.auditId ?? crypto.randomUUID(), input.actor.id, operation, input.businessId, input.pageId,
        JSON.stringify({ ...input.actor.details, type: input.type, ...details }), at);
    const [written] = await db.batch([write, history, ...input.also]);
    if (written?.meta.changes === 1) return next;
  }
  throw new DomainError("order_stops_changed", 409);
}
