// Owns D1 persistence of the per-business late-order wait (table business_counter_settings, migration 0032). The rule and
// limits are in domain/late-order.ts; HTTP is routes/owner-late-orders.ts.
import type { D1Database } from "@cloudflare/workers-types";
import { lateMinutesOrDefault } from "./late-order";

/** The business's wait in minutes; the default while the owner never saved one. */
export async function getLateMinutes(db: D1Database, businessId: string): Promise<number> {
  const row = await db.prepare("SELECT late_after_minutes AS minutes FROM business_counter_settings WHERE business_id=?").bind(businessId).first<{ minutes: number }>();
  return lateMinutesOrDefault(row?.minutes);
}

export async function setLateMinutes(db: D1Database, businessId: string, minutes: number, now: string): Promise<void> {
  await db.prepare(`INSERT INTO business_counter_settings (business_id, late_after_minutes, updated_at) VALUES (?,?,?)
    ON CONFLICT(business_id) DO UPDATE SET late_after_minutes=excluded.late_after_minutes, updated_at=excluded.updated_at`).bind(businessId, minutes, now).run();
}
