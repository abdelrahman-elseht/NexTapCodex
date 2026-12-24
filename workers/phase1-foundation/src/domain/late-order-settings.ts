// Owns D1 persistence of the per-business counter settings (table business_counter_settings, migrations 0032, 0036, 0055 and 0056):
// the late-order wait, the minutes added to the guest's countdown, the countdown's time when no item has one, and the two guest-order limits (orders a table can have waiting, minutes between two orders from one
// phone). Each save touches only its own columns, so saving one setting never resets another. Rules and limits:
// domain/late-order.ts and domain/order-limits.ts; HTTP: routes/owner-late-orders.ts and routes/owner-order-limits.ts. The
// order route reads the limits with the page (routes/pager.ts), not through here.
import type { D1Database } from "@cloudflare/workers-types";
import { defaultReadyOrDefault, lateMinutesOrDefault, readyBufferOrDefault } from "./late-order";
import { orderLimitsOrDefault, type OrderLimits } from "./order-limits";

/** The business's wait in minutes; the default while the owner never saved one. */
export async function getLateMinutes(db: D1Database, businessId: string): Promise<number> {
  const row = await db.prepare("SELECT late_after_minutes AS minutes FROM business_counter_settings WHERE business_id=?").bind(businessId).first<{ minutes: number }>();
  return lateMinutesOrDefault(row?.minutes);
}

export async function setLateMinutes(db: D1Database, businessId: string, minutes: number, now: string): Promise<void> {
  await db.prepare(`INSERT INTO business_counter_settings (business_id, late_after_minutes, updated_at) VALUES (?,?,?)
    ON CONFLICT(business_id) DO UPDATE SET late_after_minutes=excluded.late_after_minutes, updated_at=excluded.updated_at`).bind(businessId, minutes, now).run();
}

/** The guest's countdown settings: `minutes` added to an order's longest item time, and `defaultMinutes` for an order with no
 * item time (0 is off); each one's default while the owner never saved it. */
export async function getCountdown(db: D1Database, businessId: string): Promise<{ minutes: number; defaultMinutes: number }> {
  const row = await db.prepare("SELECT ready_buffer_minutes AS minutes,default_ready_minutes AS defaultMinutes FROM business_counter_settings WHERE business_id=?")
    .bind(businessId).first<{ minutes: number; defaultMinutes: number }>();
  return { minutes: readyBufferOrDefault(row?.minutes), defaultMinutes: defaultReadyOrDefault(row?.defaultMinutes) };
}

export async function setReadyBuffer(db: D1Database, businessId: string, minutes: number, now: string): Promise<void> {
  await db.prepare(`INSERT INTO business_counter_settings (business_id, ready_buffer_minutes, updated_at) VALUES (?,?,?)
    ON CONFLICT(business_id) DO UPDATE SET ready_buffer_minutes=excluded.ready_buffer_minutes, updated_at=excluded.updated_at`).bind(businessId, minutes, now).run();
}

export async function setDefaultReadyMinutes(db: D1Database, businessId: string, minutes: number, now: string): Promise<void> {
  await db.prepare(`INSERT INTO business_counter_settings (business_id, default_ready_minutes, updated_at) VALUES (?,?,?)
    ON CONFLICT(business_id) DO UPDATE SET default_ready_minutes=excluded.default_ready_minutes, updated_at=excluded.updated_at`).bind(businessId, minutes, now).run();
}

/** The business's order limits; each one's default while the owner never saved it. */
export async function getOrderLimits(db: D1Database, businessId: string): Promise<OrderLimits> {
  const row = await db.prepare("SELECT table_waiting_max AS tableWaitingMax, phone_gap_minutes AS phoneGapMinutes FROM business_counter_settings WHERE business_id=?")
    .bind(businessId).first<{ tableWaitingMax: number; phoneGapMinutes: number }>();
  return orderLimitsOrDefault(row);
}

/** Saves both limits; the late-order wait keeps its value (or its column default on a new row). */
export async function setOrderLimits(db: D1Database, businessId: string, limits: OrderLimits, now: string): Promise<void> {
  await db.prepare(`INSERT INTO business_counter_settings (business_id, table_waiting_max, phone_gap_minutes, updated_at) VALUES (?,?,?,?)
    ON CONFLICT(business_id) DO UPDATE SET table_waiting_max=excluded.table_waiting_max, phone_gap_minutes=excluded.phone_gap_minutes, updated_at=excluded.updated_at`)
    .bind(businessId, limits.tableWaitingMax, limits.phoneGapMinutes, now).run();
}
